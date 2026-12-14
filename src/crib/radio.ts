/**
 * A different song in every room, through Spotify's official embedded player.
 * Nothing is requested from Spotify until the visitor turns the house music on,
 * and no audio is hosted here.
 */

interface SpotifyController {
  loadUri(uri: string): void;
  play(): void;
  destroy(): void;
}
interface SpotifyApi {
  createController(element: HTMLElement, options: { uri: string; width: string; height: number }, ready: (controller: SpotifyController) => void): void;
}
declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyApi) => void;
  }
}

const API_SRC = 'https://open.spotify.com/embed/iframe-api/v1';

export class RoomRadio {
  private track: { id: string; title: string } | null = null;
  private controller: SpotifyController | null = null;
  private loading = false;
  private current = '';
  private now = document.createElement('span');
  private button = document.createElement('button');
  private fold = document.createElement('button');
  private frame = document.createElement('div');
  private note = document.createElement('p');
  /** Called when the visitor needs the mouse to reach the player. */
  onNeedPointer: () => void = () => {};

  constructor(private root: HTMLElement) {
    root.className = 'crib-radio';
    const bar = document.createElement('div');
    bar.className = 'bar';
    this.now.className = 'now';
    this.button.type = 'button';
    this.button.className = 'on';
    this.button.textContent = 'House music';
    this.button.setAttribute('aria-label', 'Turn on the house music (Spotify)');
    this.button.addEventListener('click', () => this.turnOn());
    this.fold.type = 'button';
    this.fold.className = 'fold';
    this.fold.hidden = true;
    this.fold.textContent = 'Hide player';
    this.fold.addEventListener('click', () => {
      const folded = this.root.classList.toggle('folded');
      this.fold.textContent = folded ? 'Show player' : 'Hide player';
    });
    bar.append(this.now, this.button, this.fold);
    this.frame.className = 'frame';
    this.note.className = 'note';
    this.note.hidden = true;
    this.note.textContent = 'Press play once. After that each room changes the song. Full songs if you are logged in to Spotify, previews if not.';
    root.append(bar, this.frame, this.note);
  }

  /** The song for the room the visitor is standing in, or null for silence. */
  setTrack(track: { id: string; title: string } | null): void {
    this.track = track;
    this.now.textContent = track ? `♪ ${track.title}` : '♪ Quiet out here';
    if (!this.controller || !track || track.id === this.current) return;
    this.current = track.id;
    this.controller.loadUri(`spotify:track:${track.id}`);
    this.controller.play();
  }

  private turnOn(): void {
    if (this.controller || this.loading) return;
    this.loading = true;
    this.onNeedPointer();
    this.button.textContent = 'Loading…';
    const slot = document.createElement('div');
    this.frame.append(slot);
    const first = this.track?.id ?? '3dgQqOiQ9fCKVhNOedd2lf';
    window.onSpotifyIframeApiReady = (api) => {
      api.createController(slot, { uri: `spotify:track:${first}`, width: '100%', height: 80 }, (controller) => {
        this.controller = controller;
        this.current = first;
        this.loading = false;
        this.button.hidden = true;
        this.fold.hidden = false;
        this.note.hidden = false;
        if (this.track && this.track.id !== first) this.setTrack(this.track);
      });
    };
    const script = document.createElement('script');
    script.src = API_SRC;
    script.async = true;
    script.addEventListener('error', () => {
      this.loading = false;
      this.button.textContent = 'House music';
      this.note.hidden = false;
      this.note.textContent = 'Could not reach Spotify. Try again in a moment.';
    });
    document.head.append(script);
  }
}
