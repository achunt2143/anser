import { answer, onMessage, phone, type Request } from '../phone.js';

/** What the tray, the lock screen and a headset show of what plays. */
export interface Playing {
  title: string;
  artist: string;
  album: string;
  /** Seconds */
  length: number;
  picture: Blob | null;
}

/** What they ask for. `toggle` comes from buttons that do not know whether it plays. */
export type Wish = 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'forward' | 'rewind' | 'release' | 'tell';

const WISHES: Record<string, Wish> = {
  play: 'toggle', playpause: 'toggle', pause: 'pause', stop: 'pause', nexttrack: 'next', prevtrack: 'previous',
  fastforwardstart: 'forward', fastforwardend: 'release', rewindstart: 'rewind', rewindend: 'release',
  updatemetadata: 'tell', updateplaystatus: 'tell',
  'media-play-button-press': 'toggle', 'media-play-pause-button-press': 'toggle', 'media-pause-button-press': 'pause', 'media-stop-button-press': 'pause',
  'media-next-track-button-press': 'next', 'media-previous-track-button-press': 'previous',
  'media-fast-forward-button-press': 'forward', 'media-fast-forward-button-release': 'release',
  'media-rewind-button-press': 'rewind', 'media-rewind-button-release': 'release',
};

interface Port {
  postMessage(message: unknown): void;
  onmessage: ((event: { data: { command: string } }) => void) | null;
}

export interface Remote {
  playing(what: Playing): void;
  status(how: 'PLAYING' | 'PAUSED' | 'STOPPED', at: number, length: number): void;
}

/** Links the app with the player in the tray and on the lock screen, and with the buttons of a headset. */
export function remote(icon: string, wished: (wish: Wish) => void): Remote {
  const heard = (command: string) => WISHES[command] && wished(WISHES[command]!);
  onMessage<string>('media-button', heard);
  const ports = (async () => {
    const self = await answer(phone<{ mozApps: { getSelf(): Request<{ connect?(name: string): Promise<Port[]> } | null> } }>().mozApps.getSelf());
    const found = (await self?.connect?.('mediacomms')) ?? [];
    for (const port of found) port.onmessage = ({ data }) => heard(data.command);
    return found;
  })().catch((error: unknown) => (console.warn(`No player in the tray: ${String(error)}`), []));
  const post = async (type: string, data: unknown) => {
    for (const port of await ports) port.postMessage({ type, data });
  };
  void post('appinfo', { origin: location.origin, icon });
  return {
    playing: ({ title, artist, album, length, picture }) => void post('nowplaying', { title, artist, album, duration: length * 1000, picture }),
    status: (playStatus, at, length) => void post('status', { playStatus, position: at * 1000, duration: length * 1000 }),
  };
}
