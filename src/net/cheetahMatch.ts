import {
  command,
  Events,
  local,
  Match,
  MatchEvent,
  noPlayer,
  on,
  simulate,
  Simulated,
  verified,
  type i32,
  type PlayerID,
  type Sender,
} from '@purrnet/cheetah';

export const enum NetOrderKind {
  Recruit = 1,
  SetRally = 2,
  LaunchRally = 3,
  SquadMove = 4,
  SquadStance = 5,
  SquadFormation = 6,
  RepairAll = 7,
  RepairAt = 8,
  TradeGoods = 9,
  AutoAttack = 10,
  SquadMode = 11,
  CityBuild = 12,
  SetSpeed = 13,
  SetPaused = 14,
  PromoteAttack = 15,
  CancelQueue = 16,
  TacticalBuff = 17,
  ScreenSquads = 18,
}

export class MatchStartEvent extends MatchEvent {
  seed: i32 = 0;
  mapId = '';
  weather = 'clear';
  timeOfDay = 'noon';
  attackerTheme = 'three_kingdoms';
  defenderTheme = 'three_kingdoms';
}

export class OrderEvent extends MatchEvent {
  tick: i32 = 0;
  playerSlot: i32 = 0;
  kind: i32 = 0;
  a = 0;
  b = 0;
  c = 0;
  d = 0;
  text = '';
}

export class TickEvent extends MatchEvent {
  tick: i32 = 0;
}

export class RosterEvent extends MatchEvent {
  playerCount: i32 = 0;
}

export class MatchRestartEvent extends MatchEvent {
  seed: i32 = 0;
}

export interface CheetahMatchCallbacks {
  onMatchStart?: (ev: {
    seed: number;
    mapId: string;
    weather: string;
    timeOfDay: string;
    attackerTheme: string;
    defenderTheme: string;
  }) => void;
  onOrder?: (ev: {
    tick: number;
    playerSlot: number;
    kind: number;
    a: number;
    b: number;
    c: number;
    d: number;
    text: string;
  }) => void;
  onTick?: (tick: number) => void;
  onRoster?: (playerCount: number) => void;
  onMatchRestart?: (seed: number) => void;
}

const _callbacks: CheetahMatchCallbacks = {};

export function setCheetahMatchCallbacks(next: CheetahMatchCallbacks): void {
  _callbacks.onMatchStart = next.onMatchStart;
  _callbacks.onOrder = next.onOrder;
  _callbacks.onTick = next.onTick;
  _callbacks.onRoster = next.onRoster;
  _callbacks.onMatchRestart = next.onMatchRestart;
}

/**
 * Deterministic PurrNet Cheetah match coordinator.
 * Runs at 30 ticks/s and broadcasts verified player commands to all peers.
 */
export class BattleMatch extends Simulated {
  static tickCount: i32 = 0;
  static playerCount: i32 = 0;
  static nextSlot: i32 = 1;
  static hostPlayer: PlayerID = noPlayer;
  static playerSlots = new Map<PlayerID, i32>();
  static started = false;
  static justRestarted = false;

  @on(Events.Started) static onStarted() {
    BattleMatch.tickCount = 0;
    BattleMatch.playerCount = 0;
    BattleMatch.nextSlot = 1;
    BattleMatch.hostPlayer = noPlayer;
    BattleMatch.playerSlots.clear();
    BattleMatch.started = false;
    BattleMatch.justRestarted = false;
  }

  @on(Events.PlayerJoined) static onPlayerJoined(e: Events.PlayerJoined) {
    if (BattleMatch.hostPlayer === noPlayer) {
      BattleMatch.hostPlayer = e.player;
    }
    if (!BattleMatch.playerSlots.has(e.player)) {
      BattleMatch.playerSlots.set(e.player, BattleMatch.nextSlot);
      BattleMatch.nextSlot += 1;
    }
    BattleMatch.playerCount = BattleMatch.playerSlots.size;
    Match.send(RosterEvent, {
      playerCount: BattleMatch.playerCount,
    });
  }

  @on(Events.PlayerLeft) static onPlayerLeft(e: Events.PlayerLeft) {
    BattleMatch.playerSlots.delete(e.player);
    BattleMatch.playerCount = BattleMatch.playerSlots.size;
    Match.send(RosterEvent, {
      playerCount: BattleMatch.playerCount,
    });
  }

  @simulate static stepTick() {
    if (!BattleMatch.started) return;
    if (BattleMatch.justRestarted) {
      BattleMatch.justRestarted = false;
      return;
    }
    BattleMatch.tickCount += 1;
    Match.send(TickEvent, { tick: BattleMatch.tickCount });
  }

  @command static startMatch(
    seed: i32,
    mapId: string,
    weather: string,
    timeOfDay: string,
    attackerTheme: string,
    defenderTheme: string,
    sender?: Sender,
  ) {
    if (sender !== BattleMatch.hostPlayer) return;
    if (BattleMatch.started) return;
    BattleMatch.started = true;
    BattleMatch.tickCount = 0;
    Match.send(MatchStartEvent, {
      seed,
      mapId,
      weather,
      timeOfDay,
      attackerTheme,
      defenderTheme,
    });
  }

  @command static sendOrder(
    kind: i32,
    a: number,
    b: number,
    c: number,
    d: number,
    text: string,
    sender?: Sender,
  ) {
    if (!BattleMatch.started) return;
    const slot = BattleMatch.playerSlots.get(sender!) ?? 0;
    if (slot < 1 || slot > 2) return;
    Match.send(OrderEvent, {
      tick: BattleMatch.tickCount + 1,
      playerSlot: slot,
      kind,
      a,
      b,
      c,
      d,
      text: text.slice(0, 256),
    });
  }

  @command static restartMatch(newSeed: i32, sender?: Sender) {
    if (sender === noPlayer) return;
    BattleMatch.started = true;
    BattleMatch.tickCount = 0;
    BattleMatch.justRestarted = true;
    Match.send(MatchRestartEvent, { seed: newSeed });
  }

  @on(MatchStartEvent) @local @verified static handleMatchStart(ev: MatchStartEvent) {
    _callbacks.onMatchStart?.({
      seed: ev.seed,
      mapId: ev.mapId,
      weather: ev.weather,
      timeOfDay: ev.timeOfDay,
      attackerTheme: ev.attackerTheme,
      defenderTheme: ev.defenderTheme,
    });
  }

  @on(OrderEvent) @local @verified static handleOrder(ev: OrderEvent) {
    _callbacks.onOrder?.({
      tick: ev.tick,
      playerSlot: ev.playerSlot,
      kind: ev.kind,
      a: ev.a,
      b: ev.b,
      c: ev.c,
      d: ev.d,
      text: ev.text,
    });
  }

  @on(TickEvent) @local @verified static handleTick(ev: TickEvent) {
    _callbacks.onTick?.(ev.tick);
  }

  @on(RosterEvent) @local @verified static handleRoster(ev: RosterEvent) {
    _callbacks.onRoster?.(ev.playerCount);
  }

  @on(MatchRestartEvent) @local @verified static handleMatchRestart(ev: MatchRestartEvent) {
    _callbacks.onMatchRestart?.(ev.seed);
  }
}
