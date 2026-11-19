/**
 * Multiplayer session orchestration for the browser client.
 *
 * The runtime owns the lobby, the in-game room panel, chat, remote avatars and
 * the movement/block relay. It never changes the offline path: the whole class
 * is only constructed when `?server=` or `VITE_MULTIPLAYER_URL` is configured.
 */
import * as THREE from 'three';
import { getTemplate, TEMPLATES } from '../content/Templates';
import type { Game } from '../engine/game/Game';
import type { GameEntity } from '../engine/entities/EntityManager';
import { NetClient, resolveServerUrl } from './NetClient';
import {
  sanitizeChat,
  type NetChatMessage,
  type NetMemberInfo,
  type NetPlayerState,
  type NetWelcome,
  type NetWorld,
} from './protocol';

const NAME_KEY = 'voxelforge.net.name';
const OP_TOKEN_KEY = 'voxelforge.net.optoken';
const MEMBER_KEY = 'voxelforge.net.member';

function newMemberToken(): string {
  try {
    const uuid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
    return `${uuid}-${Math.random().toString(16).slice(2)}`;
  } catch {
    return '';
  }
}

function loadMemberToken(): string {
  try {
    const existing = localStorage.getItem(MEMBER_KEY) || '';
    if (existing.length >= 16) return existing;
    const token = newMemberToken();
    if (token) localStorage.setItem(MEMBER_KEY, token);
    return token;
  } catch {
    return '';
  }
}

function saveMemberToken(token: string): void {
  try {
    if (token) localStorage.setItem(MEMBER_KEY, token);
    else localStorage.removeItem(MEMBER_KEY);
  } catch {
    /* private mode */
  }
}

/** Server URL from the query string, then the build-time environment. */
export function configuredServerUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const query = params.get('server') ?? '';
  const env = (import.meta.env.VITE_MULTIPLAYER_URL as string | undefined) ?? '';
  return resolveServerUrl(query || env);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || 'Wanderer';
  } catch {
    return 'Wanderer';
  }
}

function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* private mode */
  }
}

function loadOpToken(): string {
  try {
    return sessionStorage.getItem(OP_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function saveOpToken(token: string): void {
  try {
    if (token) sessionStorage.setItem(OP_TOKEN_KEY, token);
    else sessionStorage.removeItem(OP_TOKEN_KEY);
  } catch {
    /* private mode */
  }
}

interface RemoteAvatar {
  entity: GameEntity;
  target: THREE.Vector3;
  yaw: number;
  moving: boolean;
}

export class MultiplayerRuntime {
  readonly url: string;
  readonly client: NetClient;

  private game: Game;
  private name = loadName();
  private memberToken = loadMemberToken();
  private attached = false;
  private room: NetWelcome['room'] | null = null;
  private selfId = '';
  private isOp = false;
  private players = new Map<string, NetPlayerState>();
  private avatars = new Map<string, RemoteAvatar>();
  private lobbyEl?: HTMLDivElement;
  private lobbyKeyHandler?: (event: KeyboardEvent) => void;
  private prefillCode = '';
  private layerEl?: HTMLDivElement;
  private rosterEl?: HTMLDivElement;
  private metaEl?: HTMLDivElement;
  private feedEl?: HTMLDivElement;
  private chatInputEl?: HTMLInputElement;
  private chatHintEl?: HTMLDivElement;
  private chatOpen = false;
  private busy = false;
  private rosterSignature = '';
  private lastFrame = 0;
  private rafId = 0;
  private inputTimer = 0;
  private metaTimer = 0;
  private pendingQueue = false;
  private queuePosition = 0;
  private lastQueueToast = 0;
  private membersOverlay?: HTMLDivElement;
  private memberRows: NetMemberInfo[] = [];
  private memberInfo = { capacity: 0, queue: 0, locked: false, private: false };

  constructor(game: Game, serverUrl: string) {
    this.game = game;
    this.url = resolveServerUrl(serverUrl);
    this.client = new NetClient(this.url);
    this.client.handlers = {
      onPlayerJoined: (player) => {
        if (!this.attached) return;
        this.players.set(player.id, player);
        this.spawnAvatar(player);
        this.renderRoster();
      },
      onPlayerLeft: (playerId) => {
        if (!this.attached) return;
        this.players.delete(playerId);
        this.removeAvatar(playerId);
        this.renderRoster();
      },
      onSnapshot: (players) => {
        if (!this.attached) return;
        const seen = new Set<string>();
        for (const player of players) {
          seen.add(player.id);
          this.players.set(player.id, player);
          const avatar = this.avatars.get(player.id);
          if (avatar) {
            avatar.target.set(player.x, player.y, player.z);
            avatar.yaw = player.yaw;
            avatar.moving = player.moving;
          } else if (player.id !== this.selfId) {
            this.spawnAvatar(player);
          }
        }
        for (const id of [...this.avatars.keys()]) {
          if (!seen.has(id)) {
            this.players.delete(id);
            this.removeAvatar(id);
          }
        }
        this.renderRoster();
      },
      onBlock: (x, y, z, id, from) => {
        if (!this.attached || from === this.selfId) return;
        this.game.applyRemoteBlock(x, y, z, id);
      },
      onChat: (message) => {
        if (!this.attached) return;
        this.appendChat(message);
      },
      onSettings: (settings, by) => {
        if (!this.attached) return;
        if (this.room) this.room.settings = settings;
        this.renderRoster();
        if (by !== this.selfId) this.game.toast('The host updated the room settings.', 'info');
      },
      onHostChanged: (hostId, name) => {
        if (!this.attached) return;
        if (this.room) this.room.hostId = hostId;
        for (const player of this.players.values()) player.host = player.id === hostId;
        this.renderRoster();
        this.game.toast(`${name} is now the host.`, 'info');
      },
      onTime: (value) => {
        if (!this.attached) return;
        this.game.scriptSetTime(value);
      },
      onOp: (op) => {
        this.isOp = op;
        this.renderRoster();
        this.renderIdentity();
        this.updateMemberButton();
        if (!op) this.closeMembersOverlay();
        if (this.lobbyEl) {
          this.setLobbyStatus(op ? 'Operator mode enabled. Type /help in chat.' : 'Operator rights removed.', op ? 'good' : 'info');
        }
        if (this.attached) this.game.toast(op ? 'Operator mode enabled.' : 'Operator rights removed.', op ? 'good' : 'info');
      },
      onQueued: (position, size, capacity) => this.handleQueue('queued', position, size, capacity),
      onQueueUpdate: (position, size, capacity) => this.handleQueue('update', position, size, capacity),
      onMemberList: (members, info) => {
        this.memberRows = members;
        this.memberInfo = info;
        this.renderMembersOverlay();
      },
      onRoomClosed: (reason) => {
        if (!this.attached) return;
        this.game.toast(reason || 'The room closed.', 'warn');
        this.exitToMenu();
      },
      onError: (code, message) => {
        if (code === 'bad_token' || code === 'admin_disabled') {
          saveOpToken('');
          this.isOp = false;
          this.renderRoster();
          this.updateMemberButton();
        }
        if (code === 'queue_expired' || code === 'not_allowlisted' || code === 'bad_password') {
          this.pendingQueue = false;
          this.queuePosition = 0;
          this.syncQueueButton();
        }
        if (this.lobbyEl) this.setLobbyStatus(message, 'bad');
        else if (this.attached) this.game.toast(message, 'warn');
        console.warn(`[net] ${code}: ${message}`);
      },
      onClosed: (reason, intentional) => {
        if (intentional) return;
        if (this.attached) {
          this.game.toast('Disconnected from the multiplayer server.', 'bad');
          this.exitToMenu();
        } else if (this.lobbyEl) {
          this.setLobbyStatus(reason, 'bad');
        }
      },
    };
    window.addEventListener('keydown', this.onKeyDown, true);
  }

  // ------------------------------------------------------------------- lobby

  openLobby(prefillCode = ''): void {
    if (this.attached) {
      this.game.toast('You are already in a room. Leave it first.', 'warn');
      return;
    }
    if (this.lobbyEl) return;
    const params = new URLSearchParams(window.location.search);
    const code = prefillCode || params.get('room') || '';
    const overlay = document.createElement('div');
    overlay.className = 'overlay net-overlay';
    overlay.innerHTML = `
      <div class="modal net-lobby" style="width:min(780px,calc(100vw - 32px))">
        <div class="modal-head">
          <div>
            <h3>Multiplayer</h3>
            <div class="sub">Invite rooms · shared world · live block sync</div>
          </div>
          <div class="spacer"></div>
          <span class="pill green">Server configured</span>
          <button class="close-x" data-net-close>✕</button>
        </div>
        <div class="modal-body">
          <div class="net-player-row">
            <div class="field" style="flex:1;margin:0">
              <label>Your display name</label>
              <input class="input" data-net-name maxlength="20" autocomplete="off" value="${escapeHtml(this.name)}"/>
            </div>
            <div class="net-server-chip">
              <span class="dot-live"></span>
              <span class="mono">${escapeHtml(this.url)}</span>
            </div>
          </div>
          <div class="net-identity-row">
            <span class="net-identity-chip" data-net-identity-chip>Member</span>
            <span class="muted tiny" data-net-identity-note>Durable identity saved in this browser.</span>
            <button class="btn ghost small" data-net-identity-toggle type="button">Continue as guest</button>
          </div>
          <div data-net-body>
            <div class="net-empty">Connecting to ${escapeHtml(this.url)}…</div>
          </div>
          <div class="net-lobby-foot">
            <span data-net-status>Connecting…</span>
            <button class="btn ghost small hidden" data-net-queue-cancel type="button">Leave queue</button>
            <span class="muted tiny">Protocol 1 · JSON transport · optional, never required</span>
          </div>
        </div>
      </div>
    `;
    this.game.root.appendChild(overlay);
    this.lobbyEl = overlay;
    this.prefillCode = code;
    overlay.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (target === overlay || target.closest('[data-net-close]')) {
        this.closeLobby();
        return;
      }
      if (target.closest('[data-net-host]')) {
        void this.hostRoom();
        return;
      }
      if (target.closest('[data-net-join]')) {
        void this.joinRoom();
        return;
      }
      if (target.closest('[data-net-open-join]')) {
        void this.joinOpen();
        return;
      }
      if (target.closest('[data-net-open-start]')) {
        void this.startSharedWorld();
        return;
      }
      if (target.closest('[data-net-retry]')) {
        this.setLobbyStatus('Connecting…', 'info');
        void this.prepareLobby();
        return;
      }
      if (target.closest('[data-net-queue-cancel]')) {
        this.cancelQueue();
        return;
      }
      if (target.closest('[data-net-op-signin]')) {
        this.promptOpToken();
        return;
      }
      if (target.closest('[data-net-identity-toggle]')) {
        void this.toggleGuest();
        return;
      }
    });
    overlay.addEventListener('keydown', (event) => {
      const target = event.target as HTMLElement;
      if (event.key !== 'Enter' || !target.closest('[data-net-code]')) return;
      event.preventDefault();
      void this.joinRoom();
    });
    const onKey = (event: KeyboardEvent) => {
      if (this.lobbyEl !== overlay) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeLobby();
      }
    };
    this.lobbyKeyHandler = onKey;
    window.addEventListener('keydown', onKey);
    void this.prepareLobby();
  }

  /** Ask the server what it offers, then build the lobby around that. */
  private async prepareLobby(): Promise<void> {
    const overlay = this.lobbyEl;
    if (!overlay) return;
    try {
      await this.client.connect(this.readName(), this.memberToken);
      await this.client.refreshInfo();
    } catch (error) {
      if (this.lobbyEl !== overlay) return;
      this.renderLobbyBody();
      this.renderIdentity();
      this.setLobbyStatus(error instanceof Error ? error.message : 'Could not reach the multiplayer server.', 'bad');
      return;
    }
    if (this.lobbyEl !== overlay) return;
    this.renderLobbyBody();
    this.renderIdentity();
    this.setLobbyStatus(this.lobbyReadyText(), 'info');
    const token = loadOpToken();
    if (token && this.client.adminAllowed) this.client.claimOp(token);
    const codeInput = overlay.querySelector('[data-net-code]') as HTMLInputElement | null;
    if (codeInput && this.prefillCode) codeInput.focus();
    else (overlay.querySelector('[data-net-name]') as HTMLInputElement | null)?.focus();
  }

  private renderIdentity(): void {
    const chip = this.lobbyEl?.querySelector('[data-net-identity-chip]') as HTMLElement | null;
    const note = this.lobbyEl?.querySelector('[data-net-identity-note]') as HTMLElement | null;
    const toggle = this.lobbyEl?.querySelector('[data-net-identity-toggle]') as HTMLButtonElement | null;
    if (!chip || !note || !toggle) return;
    if (this.memberToken) {
      const id = this.client.member.id;
      const op = this.isOp || this.client.member.op;
      chip.textContent = op ? 'Operator' : 'Member';
      chip.className = `net-identity-chip${op ? ' op' : ''}`;
      note.textContent = id ? `Durable identity ${id.slice(0, 8)} · saved in this browser.` : 'Durable identity saved in this browser.';
      toggle.textContent = 'Continue as guest';
    } else {
      chip.textContent = 'Guest';
      chip.className = 'net-identity-chip guest';
      note.textContent = 'Anonymous session — no durable identity.';
      toggle.textContent = 'Create member identity';
    }
  }

  private async toggleGuest(): Promise<void> {
    const wasMember = !!this.memberToken;
    this.memberToken = wasMember ? '' : loadMemberToken();
    saveMemberToken(this.memberToken);
    this.client.close();
    this.setLobbyStatus(wasMember ? 'Continuing as a guest — no durable identity.' : 'Member identity created.', 'info');
    await this.prepareLobby();
  }

  private lobbyReadyText(): string {
    const modes = this.client.modes;
    const capacity = this.client.openWorld?.capacity || this.client.capacity;
    const capText = capacity ? ` · up to ${capacity} players` : '';
    if (modes.includes('open') && !modes.includes('rooms')) {
      return `Shared world${capText} · saved on the server.`;
    }
    if (modes.includes('open')) return 'Rooms and the shared world are both open.';
    return 'Ready. Rooms hold up to 8 players.';
  }

  private renderLobbyBody(): void {
    const body = this.lobbyEl?.querySelector('[data-net-body]') as HTMLElement | null;
    if (!body) return;
    if (!this.client.connected) {
      body.innerHTML = `
        <div class="net-empty">
          <p>The multiplayer server is not responding.</p>
          <p class="muted tiny">Start it with <b>npm run server</b>, then try again.</p>
          <button class="btn ghost" data-net-retry>Try again</button>
        </div>
      `;
      return;
    }
    const modes = this.client.modes;
    const rooms = modes.includes('rooms');
    const open = modes.includes('open');
    const shared = this.client.openWorld;
    const access = this.client.openAccess;
    const gated = access.locked || access.private;
    const templateOptions = TEMPLATES.map(
      (template) =>
        `<option value="${template.key}"${template.key === 'creative' ? ' selected' : ''}>${escapeHtml(template.name)} — ${escapeHtml(template.subtitle)}</option>`,
    ).join('');
    const passwordField = access.locked
      ? `<div class="field">
           <label>Password</label>
           <input class="input" type="password" data-net-open-password autocomplete="off" spellcheck="false" placeholder="Shared-world password"/>
         </div>`
      : '';
    const roomsHtml = rooms
      ? `<div class="net-grid">
            <section class="net-card">
              <h4>Host a room</h4>
              <p class="muted">Your seed, structures and edits become the shared world. Leaving closes the room.</p>
              <div class="field">
                <label>Template</label>
                <select class="input" data-net-template>${templateOptions}</select>
              </div>
              <button class="btn primary wide" data-net-host>Create invite room</button>
            </section>
            <section class="net-card">
              <h4>Join a room</h4>
              <p class="muted">Paste the code from an invite, for example <b>CINDER-4F2K</b>.</p>
              <div class="field">
                <label>Room code</label>
                <input class="input" data-net-code maxlength="24" autocomplete="off" spellcheck="false" placeholder="CINDER-4F2K" value="${escapeHtml(this.prefillCode)}"/>
              </div>
              <button class="btn blue wide" data-net-join>Join room</button>
            </section>
          </div>`
      : '';
    const sharedHtml = open
      ? `<section class="net-shared">
            <div class="net-shared-info">
              <h4>Shared world${access.private ? ' <span class="pill gold tiny-pill">Private</span>' : ''}</h4>
              <p class="muted">One persistent world for everyone on this server. Blocks are saved on the server, not in this browser.</p>
              <div class="net-shared-meta">${
                shared
                  ? `${escapeHtml(shared.templateName)} · ${shared.edits} edits · ${shared.players}/${shared.capacity} online${shared.queue ? ` · ${shared.queue} queued` : ''}`
                  : 'Not created yet — the first player picks the template.'
              }</div>
              ${gated ? `<div class="net-shared-flags">${access.locked ? 'Password required' : ''}${access.locked && access.private ? ' · ' : ''}${access.private ? 'Allowlisted names only' : ''}</div>` : ''}
            </div>
            <div class="net-shared-actions">
              ${passwordField}
              ${
                shared
                  ? '<button class="btn blue wide" data-net-open-join>Join shared world</button>'
                  : `<div class="field">
                       <label>First world template</label>
                       <select class="input" data-net-open-template>${templateOptions}</select>
                     </div>
                     <button class="btn primary wide" data-net-open-start>Start shared world</button>`
              }
              ${this.client.adminAllowed ? '<button class="btn ghost small wide" data-net-op-signin>Operator sign-in</button>' : ''}
            </div>
          </section>`
      : '';
    body.innerHTML = `${roomsHtml}${sharedHtml}`;
    if (!roomsHtml && !sharedHtml) {
      body.innerHTML = '<div class="net-empty">This server has no mode enabled.</div>';
    }
  }

  private closeLobby(): void {
    if (this.lobbyKeyHandler) {
      window.removeEventListener('keydown', this.lobbyKeyHandler);
      this.lobbyKeyHandler = undefined;
    }
    if (this.pendingQueue) {
      this.pendingQueue = false;
      this.queuePosition = 0;
      this.client.cancelPendingJoin('Left the shared-world queue.');
    }
    this.lobbyEl?.remove();
    this.lobbyEl = undefined;
    this.busy = false;
  }

  private queueText(position: number, size: number, capacity: number): string {
    return `Queued at position ${position} of ${size} · ${capacity} playing. Keep this window open.`;
  }

  private handleQueue(_kind: 'queued' | 'update', position: number, size: number, capacity: number): void {
    this.pendingQueue = true;
    this.queuePosition = position;
    this.memberInfo.capacity = capacity;
    this.memberInfo.queue = size;
    const text = this.queueText(position, size, capacity);
    this.setLobbyStatus(text, 'info');
    this.setLobbyBusy(true);
    const now = performance.now();
    if (this.attached && now - this.lastQueueToast > 5000) {
      this.lastQueueToast = now;
      this.game.toast(text, 'info');
    }
    this.syncQueueButton();
  }

  private syncQueueButton(): void {
    const button = this.lobbyEl?.querySelector('[data-net-queue-cancel]') as HTMLElement | null;
    if (button) button.classList.toggle('hidden', !this.pendingQueue);
  }

  private cancelQueue(): void {
    if (!this.pendingQueue) return;
    this.pendingQueue = false;
    this.queuePosition = 0;
    this.client.cancelPendingJoin('Left the shared-world queue.');
    this.syncQueueButton();
    this.setLobbyBusy(false);
    this.setLobbyStatus('Left the shared-world queue.', 'info');
  }

  private readName(): string {
    const input = this.lobbyEl?.querySelector('[data-net-name]') as HTMLInputElement | null;
    const value = (input?.value || this.name).replace(/\s+/g, ' ').trim().slice(0, 20) || 'Wanderer';
    this.name = value;
    saveName(value);
    return value;
  }

  private readOpenPassword(): string {
    const input = this.lobbyEl?.querySelector('[data-net-open-password]') as HTMLInputElement | null;
    return (input?.value || '').trim();
  }

  private promptOpToken(): void {
    const entered = window.prompt('Operator token for this server');
    if (entered === null) return;
    const token = entered.trim();
    saveOpToken(token);
    if (!token) {
      this.setLobbyStatus('Operator token cleared.', 'info');
      return;
    }
    this.client.claimOp(token);
    this.setLobbyStatus('Checking the operator token…', 'info');
  }

  private setLobbyStatus(text: string, kind: 'info' | 'good' | 'bad' = 'info'): void {
    const el = this.lobbyEl?.querySelector('[data-net-status]') as HTMLElement | null;
    if (!el) return;
    el.textContent = text;
    el.className = kind === 'bad' ? 'bad' : kind === 'good' ? 'good' : '';
  }

  private setLobbyBusy(busy: boolean): void {
    this.busy = busy;
    for (const selector of [
      '[data-net-host]',
      '[data-net-join]',
      '[data-net-open-start]',
      '[data-net-open-join]',
      '[data-net-retry]',
      '[data-net-op-signin]',
    ]) {
      const button = this.lobbyEl?.querySelector(selector);
      if (button instanceof HTMLButtonElement) button.disabled = busy;
    }
    for (const selector of [
      '[data-net-name]',
      '[data-net-template]',
      '[data-net-open-template]',
      '[data-net-open-password]',
    ]) {
      const input = this.lobbyEl?.querySelector(selector) as HTMLInputElement | HTMLSelectElement | null;
      if (input) input.disabled = busy;
    }
  }

  /** Build the world descriptor the server persists as this room's world. */
  private worldDescriptor(): NetWorld {
    const player = this.game.player;
    return {
      templateKey: this.game.template.key,
      templateName: this.game.template.name,
      seed: this.game.seed,
      baseY: this.game.baseY,
      skyTime: this.game.sky.time,
      rules: { ...this.game.rules },
      spawn: [player.position.x, player.position.y + 0.05, player.position.z],
      edits: this.game.world.getEdits(),
    };
  }

  private async hostRoom(): Promise<void> {
    if (this.busy) return;
    if (this.client.modes.length && !this.client.modes.includes('rooms')) {
      this.setLobbyStatus('This server does not host invite rooms.', 'bad');
      return;
    }
    const name = this.readName();
    const select = this.lobbyEl?.querySelector('[data-net-template]') as HTMLSelectElement | null;
    const template = getTemplate((select?.value || 'creative') as Parameters<typeof getTemplate>[0]);
    this.setLobbyBusy(true);
    this.setLobbyStatus('Generating the world…', 'info');
    this.closeLobby();
    await this.game.launch(template);
    if (!this.game.started) {
      this.game.multiplayerActive = false;
      return;
    }
    // Set before the network round trip so the freshly generated world is
    // never written over the local single-player save.
    this.game.multiplayerActive = true;
    try {
      const welcome = await this.client.createRoom(this.worldDescriptor(), name);
      this.attach(welcome);
    } catch (error) {
      this.game.toast(error instanceof Error ? error.message : 'Could not create the room.', 'bad');
      this.game.returnToMenu();
    }
  }

  private async joinRoom(): Promise<void> {
    if (this.busy) return;
    if (this.client.modes.length && !this.client.modes.includes('rooms')) {
      this.setLobbyStatus('This server does not host invite rooms.', 'bad');
      return;
    }
    const name = this.readName();
    const codeInput = this.lobbyEl?.querySelector('[data-net-code]') as HTMLInputElement | null;
    const code = (codeInput?.value || '').trim();
    if (!code) {
      this.setLobbyStatus('Enter the room code from your invite.', 'bad');
      codeInput?.focus();
      return;
    }
    this.setLobbyBusy(true);
    this.setLobbyStatus(`Joining ${code.toUpperCase()}…`, 'info');
    let welcome: NetWelcome;
    try {
      welcome = await this.client.joinRoom(code, name);
    } catch (error) {
      this.setLobbyBusy(false);
      this.setLobbyStatus(error instanceof Error ? error.message : 'Could not join that room.', 'bad');
      return;
    }
    this.closeLobby();
    await this.launchFromWelcome(welcome);
  }

  private async joinOpen(): Promise<void> {
    if (this.busy) return;
    if (!this.client.modes.includes('open')) {
      this.setLobbyStatus('This server does not host a shared world.', 'bad');
      return;
    }
    const password = this.readOpenPassword();
    if (this.client.openAccess.locked && !password) {
      this.setLobbyStatus('This shared world needs a password.', 'bad');
      (this.lobbyEl?.querySelector('[data-net-open-password]') as HTMLInputElement | null)?.focus();
      return;
    }
    const name = this.readName();
    this.setLobbyBusy(true);
    this.setLobbyStatus('Joining the shared world…', 'info');
    let welcome: NetWelcome;
    try {
      welcome = await this.client.joinOpen(name, password);
      this.rememberOpenWorld(welcome);
    } catch (error) {
      this.setLobbyBusy(false);
      this.setLobbyStatus(error instanceof Error ? error.message : 'Could not join the shared world.', 'bad');
      return;
    }
    this.closeLobby();
    await this.launchFromWelcome(welcome);
  }

  private async startSharedWorld(): Promise<void> {
    if (this.busy) return;
    if (!this.client.modes.includes('open')) {
      this.setLobbyStatus('This server does not host a shared world.', 'bad');
      return;
    }
    const password = this.readOpenPassword();
    if (this.client.openAccess.locked && !password) {
      this.setLobbyStatus('This shared world needs a password.', 'bad');
      (this.lobbyEl?.querySelector('[data-net-open-password]') as HTMLInputElement | null)?.focus();
      return;
    }
    const name = this.readName();
    this.setLobbyBusy(true);
    this.setLobbyStatus('Checking shared-world access…', 'info');
    try {
      await this.client.checkOpen(name, password);
    } catch (error) {
      this.setLobbyBusy(false);
      this.setLobbyStatus(error instanceof Error ? error.message : 'Could not check shared-world access.', 'bad');
      return;
    }
    const select = this.lobbyEl?.querySelector('[data-net-open-template]') as HTMLSelectElement | null;
    const template = getTemplate((select?.value || 'creative') as Parameters<typeof getTemplate>[0]);
    this.setLobbyStatus('Generating the shared world…', 'info');
    this.closeLobby();
    await this.game.launch(template);
    if (!this.game.started) {
      this.game.multiplayerActive = false;
      return;
    }
    this.game.multiplayerActive = true;
    try {
      const welcome = await this.client.joinOpen(name, password, this.worldDescriptor());
      this.rememberOpenWorld(welcome);
      // Another player may have created the world while ours was generating.
      // In that case the server's descriptor wins and we regenerate to match it.
      if (welcome.world.seed !== this.game.seed || welcome.world.templateKey !== this.game.template.key) {
        await this.launchFromWelcome(welcome);
        return;
      }
      this.attach(welcome);
    } catch (error) {
      this.game.toast(error instanceof Error ? error.message : 'Could not start the shared world.', 'bad');
      this.game.returnToMenu();
    }
  }

  private rememberOpenWorld(welcome: NetWelcome): void {
    this.client.openWorld = {
      templateKey: welcome.world.templateKey,
      templateName: welcome.world.templateName,
      players: welcome.players.length,
      capacity: this.client.openWorld?.capacity || this.client.capacity || 0,
      queue: this.client.queue,
      edits: welcome.world.edits.length,
      locked: this.client.openAccess.locked,
      private: this.client.openAccess.private,
    };
  }

  private async launchFromWelcome(welcome: NetWelcome): Promise<void> {
    const template =
      getTemplate(welcome.world.templateKey as Parameters<typeof getTemplate>[0]) || getTemplate('creative');
    this.selfId = welcome.you.id;
    this.room = welcome.room;
    this.game.multiplayerActive = true;
    await this.game.launch(template, undefined, {
      seed: welcome.world.seed,
      baseY: welcome.world.baseY,
      skyTime: welcome.world.skyTime,
      rules: welcome.world.rules,
      edits: welcome.world.edits,
      spawn: welcome.you.spawn,
      yaw: welcome.you.yaw,
    });
    if (!this.game.started) {
      this.cleanupTransport();
      this.game.multiplayerActive = false;
      return;
    }
    this.attach(welcome);
  }

  // ----------------------------------------------------------------- session

  private attach(welcome: NetWelcome): void {
    this.attached = true;
    this.room = welcome.room;
    this.selfId = welcome.you.id;
    this.isOp = welcome.you.op === true;
    this.pendingQueue = false;
    this.queuePosition = 0;
    this.lastQueueToast = 0;
    const shared = welcome.room.code === 'SHARED';
    this.players.clear();
    for (const player of welcome.players) this.players.set(player.id, player);
    this.game.multiplayerActive = true;
    this.game.onBlockEdited = (x, y, z, id) => {
      if (this.attached) this.client.sendBlock(x, y, z, id);
    };
    this.game.onLeaveRoomRequested = () => this.leave();
    this.buildSessionUI();
    this.renderRoster();
    for (const player of this.players.values()) this.spawnAvatar(player);
    this.appendChat({
      from: 'server',
      name: 'Room',
      text: shared
        ? `Joined the shared world (${welcome.room.templateName}). Edits save on the server. Press Enter to chat.`
        : `Joined ${welcome.room.code}. Press Enter to chat.`,
      at: Date.now(),
      system: true,
    });
    this.game.toast(
      shared
        ? 'Joined the shared world. Press Enter to chat.'
        : welcome.you.host
          ? `Room ${welcome.room.code} is live. Copy the invite from the room panel.`
          : `Joined ${welcome.room.code}. Press Enter to chat.`,
      'good',
    );
    this.startLoop();
    this.inputTimer = window.setInterval(() => this.sendInput(), 66);
    this.metaTimer = window.setInterval(() => this.updateMeta(), 500);
  }

  private get sharedRoom(): boolean {
    return this.room?.code === 'SHARED';
  }

  private buildSessionUI(): void {
    const layer = document.createElement('div');
    layer.className = 'net-layer';
    const shared = this.sharedRoom;
    layer.innerHTML = `
      <div class="net-session">
        <div class="net-session-head">
          <span class="dot-live"></span>
          <b data-net-room-code>${escapeHtml(shared ? 'SHARED' : this.room?.code ?? 'ROOM')}</b>
          <div class="spacer"></div>
          ${shared ? '' : '<button class="btn ghost small" data-net-copy title="Copy invite link">Invite</button>'}
          <button class="btn ghost small hidden" data-net-members title="Members and access">Members</button>
          <button class="btn ghost small danger-text" data-net-leave title="Leave the room">Leave</button>
        </div>
        <div class="net-session-meta" data-net-meta></div>
        <div class="net-roster" data-net-roster></div>
      </div>
      <div class="net-feed" data-net-feed></div>
      <div class="net-chat-bar">
        <div class="net-chat-hint" data-net-hint>Press <kbd>Enter</kbd> to chat${shared ? ' · <kbd>/help</kbd> for commands' : ''}</div>
        <input class="net-chat-input hidden" data-net-chat maxlength="180" autocomplete="off" placeholder="Say something…"/>
      </div>
    `;
    this.game.root.appendChild(layer);
    this.layerEl = layer;
    this.rosterEl = layer.querySelector('[data-net-roster]') as HTMLDivElement;
    this.metaEl = layer.querySelector('[data-net-meta]') as HTMLDivElement;
    this.feedEl = layer.querySelector('[data-net-feed]') as HTMLDivElement;
    this.chatInputEl = layer.querySelector('[data-net-chat]') as HTMLInputElement;
    this.chatHintEl = layer.querySelector('[data-net-hint]') as HTMLDivElement;
    layer.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (this.membersOverlay && target === this.membersOverlay) {
        this.closeMembersOverlay();
        return;
      }
      if (target.closest('[data-net-members-close]')) {
        this.closeMembersOverlay();
        return;
      }
      if (target.closest('[data-net-members]')) {
        this.openMembersOverlay();
        return;
      }
      if (target.closest('[data-net-member-add]')) {
        const input = this.membersOverlay?.querySelector('[data-net-member-input]') as HTMLInputElement | null;
        const value = (input?.value || '').trim();
        if (value) {
          this.client.setAllowlisted(value, true);
          if (input) input.value = '';
          this.game.toast(`Allowlisting ${value}…`, 'info');
        }
        return;
      }
      const allowButton = target.closest('[data-member-allow]') as HTMLElement | null;
      if (allowButton) {
        const id = allowButton.dataset.memberAllow || '';
        if (id) this.client.setAllowlisted(id, allowButton.dataset.allow === '1');
        return;
      }
      const opButton = target.closest('[data-member-op]') as HTMLElement | null;
      if (opButton) {
        const id = opButton.dataset.memberOp || '';
        if (id) this.client.setMemberOp(id, opButton.dataset.op === '1');
        return;
      }
      if (target.closest('[data-net-copy]')) {
        void this.copyInvite();
        return;
      }
      if (target.closest('[data-net-leave]')) this.leave();
    });
    this.chatInputEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        this.sendChat();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeChat();
      }
    });
    this.updateMemberButton();
    this.updateMeta();
  }

  private updateMemberButton(): void {
    const button = this.layerEl?.querySelector('[data-net-members]') as HTMLElement | null;
    if (button) button.classList.toggle('hidden', !this.isOp);
    if (!this.isOp) this.closeMembersOverlay();
  }

  private openMembersOverlay(): void {
    if (!this.isOp || !this.layerEl) return;
    if (!this.membersOverlay) this.buildMembersOverlay();
    this.membersOverlay?.classList.remove('hidden');
    this.client.requestMembers();
    this.renderMembersOverlay();
  }

  private closeMembersOverlay(): void {
    this.membersOverlay?.classList.add('hidden');
  }

  private buildMembersOverlay(): void {
    if (!this.layerEl || this.membersOverlay) return;
    const overlay = document.createElement('div');
    overlay.className = 'net-members-overlay hidden';
    overlay.innerHTML = `
      <div class="net-members-panel">
        <div class="net-members-head">
          <div>
            <b>Members &amp; access</b>
            <div class="muted tiny">Durable identities and allowlist live on the server.</div>
          </div>
          <div class="spacer"></div>
          <button class="close-x" data-net-members-close>✕</button>
        </div>
        <div class="net-members-info" data-net-members-info></div>
        <div class="net-members-add">
          <input class="input" data-net-member-input maxlength="40" autocomplete="off" spellcheck="false" placeholder="Member name or id"/>
          <button class="btn ghost small" data-net-member-add type="button">Allowlist</button>
        </div>
        <div class="net-members-list" data-net-members-list></div>
      </div>
    `;
    this.layerEl.appendChild(overlay);
    this.membersOverlay = overlay;
    this.renderMembersOverlay();
  }

  private renderMembersOverlay(): void {
    if (!this.membersOverlay) return;
    const info = this.membersOverlay.querySelector('[data-net-members-info]') as HTMLElement | null;
    const list = this.membersOverlay.querySelector('[data-net-members-list]') as HTMLElement | null;
    if (!info || !list) return;
    const allowed = this.memberRows.filter((member) => member.allowlisted).length;
    const online = this.memberRows.filter((member) => member.online).length;
    const capacity = this.memberInfo.capacity || this.client.capacity || 0;
    info.textContent = `${this.memberRows.length} member${this.memberRows.length === 1 ? '' : 's'} · ${allowed} allowlisted · ${online} online · ${this.memberInfo.queue} queued · capacity ${capacity || '—'}`;
    if (!this.memberRows.length) {
      list.innerHTML = '<div class="net-empty">No members yet. Players who join with a member identity appear here.</div>';
      return;
    }
    list.innerHTML = this.memberRows
      .map((member) => {
        const label = member.name || member.id.slice(0, 8);
        const role = member.op
          ? '<span class="pill gold tiny-pill">Op</span>'
          : member.allowlisted
            ? '<span class="pill green tiny-pill">Allowed</span>'
            : '<span class="pill tiny-pill">Member</span>';
        return `<div class="net-member-row">
          <span class="net-player-dot" style="background:${member.online ? '#8ce05f' : '#546a78'}"></span>
          <span class="net-member-name">${escapeHtml(label)}${member.online ? ' <span class="muted tiny">online</span>' : ''}</span>
          ${role}
          ${member.op ? '' : `<button class="btn ghost small" data-member-allow="${escapeHtml(member.id)}" data-allow="${member.allowlisted ? '0' : '1'}" type="button">${member.allowlisted ? 'Unallow' : 'Allow'}</button>`}
          <button class="btn ghost small" data-member-op="${escapeHtml(member.id)}" data-op="${member.op ? '0' : '1'}" type="button">${member.op ? 'Deop' : 'Op'}</button>
        </div>`;
      })
      .join('');
  }

  private renderRoster(): void {
    if (!this.rosterEl) return;
    const players = [...this.players.values()].sort((a, b) => {
      if (a.host !== b.host) return a.host ? -1 : 1;
      if (a.id === this.selfId) return -1;
      if (b.id === this.selfId) return 1;
      return a.name.localeCompare(b.name);
    });
    const signature = players
      .map(
        (p) =>
          `${p.id}:${p.name}:${p.host}:${p.member ? 'm' : 'g'}:${p.id === this.selfId ? this.isOp : p.op}`,
      )
      .join('|');
    if (signature === this.rosterSignature) return;
    this.rosterSignature = signature;
    this.rosterEl.innerHTML = players
      .map((player) => {
        const self = player.id === this.selfId;
        const op = self ? this.isOp : player.op === true;
        const member = self ? !!this.client.member.id : player.member === true;
        return `<div class="net-player${self ? ' self' : ''}">
          <span class="net-player-dot" style="background:${player.host ? '#f7c65a' : self ? '#8ce05f' : '#7bb7dd'}"></span>
          <span class="net-player-name">${escapeHtml(player.name)}${self ? ' (you)' : ''}</span>
          ${player.host ? '<span class="pill gold tiny-pill">Host</span>' : ''}
          ${op && !player.host ? '<span class="pill gold tiny-pill">Op</span>' : ''}
          ${member ? '<span class="pill blue tiny-pill">Member</span>' : ''}
        </div>`;
      })
      .join('');
  }

  private updateMeta(): void {
    if (!this.metaEl || !this.room) return;
    const max = this.room.settings.maxPlayers || 8;
    const latency = Math.round(this.client.latency);
    const role = this.isOp ? 'operator' : this.client.member.id ? 'member' : 'guest';
    this.metaEl.textContent = `${this.players.size}/${max} players · ${latency > 0 ? `${latency} ms` : 'syncing…'} · ${role}`;
  }

  private spawnAvatar(player: NetPlayerState): void {
    if (player.id === this.selfId || this.avatars.has(player.id)) return;
    if (!this.game.entities) return;
    const entity = this.game.entities.spawn(
      'human:adventurer',
      new THREE.Vector3(player.x, player.y, player.z),
      {
        name: player.name,
        role: player.host ? 'Host' : 'Player',
        behavior: 'stationary',
        id: `net_player_${player.id}`,
        exactY: true,
      },
    );
    if (!entity) return;
    entity.isRemote = true;
    entity.root.rotation.y = player.yaw;
    this.avatars.set(player.id, {
      entity,
      target: new THREE.Vector3(player.x, player.y, player.z),
      yaw: player.yaw,
      moving: player.moving,
    });
  }

  private removeAvatar(playerId: string): void {
    const avatar = this.avatars.get(playerId);
    if (!avatar) return;
    this.avatars.delete(playerId);
    if (this.game.started && this.game.entities?.entities.includes(avatar.entity)) {
      this.game.entities.remove(avatar.entity);
    }
  }

  private removeAllAvatars(): void {
    for (const id of [...this.avatars.keys()]) this.removeAvatar(id);
  }

  private startLoop(): void {
    this.stopLoop();
    this.lastFrame = performance.now();
    const frame = () => {
      if (!this.attached) return;
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0.001, (now - this.lastFrame) / 1000));
      this.lastFrame = now;
      for (const avatar of this.avatars.values()) {
        avatar.entity.position.lerp(avatar.target, Math.min(1, dt * 12));
        let delta = avatar.yaw - avatar.entity.yaw;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        avatar.entity.yaw += delta * Math.min(1, dt * 10);
        avatar.entity.remoteMoving = avatar.moving;
        avatar.entity.root.position.copy(avatar.entity.position);
        avatar.entity.root.rotation.y = avatar.entity.yaw;
      }
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  private stopLoop(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private sendInput(): void {
    if (!this.attached || !this.game.player) return;
    const player = this.game.player;
    const moving = Math.hypot(player.velocity.x, player.velocity.z) > 0.6;
    this.client.sendInput(player.position.x, player.position.y, player.position.z, player.yaw, player.pitch, moving);
  }

  // -------------------------------------------------------------------- chat

  private get canChat(): boolean {
    return (
      this.attached &&
      this.game.started &&
      !this.game.paused &&
      !this.game.uiOpen &&
      !this.game.studioOpen &&
      !this.game.input.touchMode
    );
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.attached) return;
    const target = event.target as HTMLElement | null;
    const typing =
      !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
    if (event.key === 'Enter') {
      if (this.membersOverlay && !this.membersOverlay.classList.contains('hidden')) return;
      if (this.chatOpen) {
        event.preventDefault();
        event.stopPropagation();
        this.sendChat();
        return;
      }
      if (!typing && this.canChat) {
        event.preventDefault();
        event.stopPropagation();
        this.openChat();
      }
      return;
    }
    if (event.key === 'Escape') {
      if (this.membersOverlay && !this.membersOverlay.classList.contains('hidden')) {
        event.preventDefault();
        event.stopPropagation();
        this.closeMembersOverlay();
        return;
      }
      if (this.chatOpen) {
        event.preventDefault();
        event.stopPropagation();
        this.closeChat();
      }
    }
  };

  private openChat(): void {
    if (!this.chatInputEl || this.chatOpen) return;
    this.chatOpen = true;
    this.chatInputEl.classList.remove('hidden');
    this.chatHintEl?.classList.add('hidden');
    this.game.suppressPointerPause = true;
    this.game.input.exitLock();
    this.chatInputEl.value = '';
    this.chatInputEl.focus();
  }

  private closeChat(): void {
    if (!this.chatOpen) return;
    this.chatOpen = false;
    this.chatInputEl?.classList.add('hidden');
    this.chatHintEl?.classList.remove('hidden');
    this.game.suppressPointerPause = false;
    this.chatInputEl?.blur();
    if (this.canChat) this.game.input.requestLock();
  }

  private sendChat(): void {
    const text = sanitizeChat(this.chatInputEl?.value ?? '');
    if (text) this.client.sendChat(text);
    this.closeChat();
  }

  private appendChat(message: NetChatMessage): void {
    if (!this.feedEl) return;
    const line = document.createElement('div');
    line.className = `net-chat-line${message.system ? ' system' : ''}`;
    const name = message.system ? 'Server' : message.name || 'Player';
    line.innerHTML = `<b>${escapeHtml(name)}</b><span>${escapeHtml(message.text)}</span>`;
    this.feedEl.appendChild(line);
    while (this.feedEl.childElementCount > 8) this.feedEl.firstElementChild?.remove();
  }

  // ------------------------------------------------------------------ invites

  private inviteLink(): string {
    const url = new URL(window.location.href);
    url.searchParams.set('server', this.url);
    if (this.room) url.searchParams.set('room', this.room.code);
    return url.toString();
  }

  private async copyInvite(): Promise<void> {
    const link = this.inviteLink();
    try {
      await navigator.clipboard.writeText(link);
      this.game.toast('Invite link copied. Send it to a friend.', 'good');
    } catch {
      window.prompt('Copy this invite link:', link);
    }
  }

  // ------------------------------------------------------------------ cleanup

  /** Called after the game returns to the main menu. */
  handleGameExit(): void {
    this.cleanupTransport();
    this.game.multiplayerActive = false;
  }

  /** Leave the current room and go back to the main menu. */
  leave(): void {
    if (!this.attached) return;
    const isHost = !!this.room && this.room.hostId === this.selfId;
    if (isHost) this.client.close();
    else this.client.leave();
    if (this.game.started) {
      // Keep multiplayerActive true through returnToMenu so saveGame() skips.
      this.game.returnToMenu();
    } else {
      this.cleanupTransport();
      this.game.multiplayerActive = false;
    }
  }

  private exitToMenu(): void {
    if (this.game.started) {
      this.game.returnToMenu();
      return;
    }
    this.cleanupTransport();
    this.game.multiplayerActive = false;
  }

  private cleanupTransport(): void {
    const attached = this.attached;
    this.attached = false;
    if (this.chatOpen) {
      this.chatOpen = false;
      this.game.suppressPointerPause = false;
    }
    this.stopLoop();
    if (this.inputTimer) window.clearInterval(this.inputTimer);
    if (this.metaTimer) window.clearInterval(this.metaTimer);
    this.inputTimer = 0;
    this.metaTimer = 0;
    this.game.onBlockEdited = undefined;
    this.game.onLeaveRoomRequested = undefined;
    if (attached) this.removeAllAvatars();
    this.avatars.clear();
    this.players.clear();
    this.room = null;
    this.rosterSignature = '';
    this.layerEl?.remove();
    this.layerEl = undefined;
    this.rosterEl = undefined;
    this.metaEl = undefined;
    this.feedEl = undefined;
    this.chatInputEl = undefined;
    this.chatHintEl = undefined;
    this.client.close();
  }
}
