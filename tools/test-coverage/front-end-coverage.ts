import { GlobalWindow } from 'happy-dom';
import { cloneElement, isValidElement, type ReactNode } from 'react';

/** Browser APIs for component tests. The product routes run against the local test API. */
export default class FrontEndCoverage {
  /** Nested Server Components the coverage renderer will resolve before paint. */
  static readonly SERVER_TREE_DEPTH = 32;

  /** Frames a looping scene may draw before the test stub stops the loop. */
  static readonly ANIMATION_FRAMES = 8;

  /** Delay of one stubbed animation frame, in milliseconds. */
  static readonly ANIMATION_FRAME_MS = 16;

  /** Longest wait for an answer of the test API, in milliseconds. */
  static readonly REQUEST_TIMEOUT_MS = 20000;

  /** Requests of the page that the test API has not answered yet. */
  private static openRequests = 0;

  /** Counts a request while it is open, so a page that still waits is not taken as settled. */
  static async track<Answer>(request: () => Promise<Answer>): Promise<Answer> {
    FrontEndCoverage.openRequests += 1;
    try {
      return await request();
    } finally {
      FrontEndCoverage.openRequests -= 1;
    }
  }

  /** Width given to every element so a scene can size and pick. */
  static readonly LAYOUT_WIDTH = 320;

  /** Height given to every element so a scene can size and pick. */
  static readonly LAYOUT_HEIGHT = 240;

  static ensureDom(): void {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    if (typeof document === 'undefined') {
      const window = new GlobalWindow({ url: 'http://127.0.0.1:5176/' });
      const globals = globalThis as Record<string, unknown>;
      Object.getOwnPropertyNames(window).forEach((key) => {
        if (key in globals) return;
        globals[key] = window[key as keyof typeof window];
      });
      globals.window = window;
      globals.document = window.document;
      globals.navigator = window.navigator;
      ['FormData', 'Event', 'MouseEvent', 'File', 'Blob', 'FileReader', 'HTMLInputElement',
        'HTMLTextAreaElement', 'HTMLSelectElement', 'HTMLFormElement', 'HTMLElement']
        .forEach((key) => {
          if (key in window) globals[key] = window[key as keyof typeof window];
        });
    }
    if (!document.getElementById('root')) {
      const root = document.createElement('div');
      root.id = 'root';
      document.body.append(root);
    }
    FrontEndCoverage.stubBrowser();
  }

  /** Puts the browser at an address: a public page reads its selection from it (039/FR-005). */
  static visit(address: string): void {
    window.history.replaceState(null, '', address);
  }

  static stubBrowser(): void {
    const host = globalThis as Record<string, unknown>;
    if (typeof host.print !== 'function') {
      host.print = (): void => undefined;
    }
    if (typeof window !== 'undefined' && typeof window.print !== 'function') {
      window.print = (): void => undefined;
    }
    URL.createObjectURL = (): string => 'blob:coverage';
    URL.revokeObjectURL = (): void => undefined;
    FrontEndCoverage.stubMedia();
    FrontEndCoverage.stubCanvas();
    FrontEndCoverage.stubLayout();
    FrontEndCoverage.stubIntersection();
    FrontEndCoverage.stubAnimation();
    FrontEndCoverage.stubMatchMedia();
  }

  /** happy-dom reports a zero box, so a scene never sizes its canvas or hits a figure. */
  static stubLayout(): void {
    if (typeof HTMLElement === 'undefined') return;
    const proto = HTMLElement.prototype as HTMLElement & { xnuLayoutStub?: boolean };
    if (proto.xnuLayoutStub) return;
    proto.xnuLayoutStub = true;
    Object.defineProperty(proto, 'clientWidth', {
      configurable: true,
      get(): number {
        return FrontEndCoverage.LAYOUT_WIDTH;
      },
    });
    Object.defineProperty(proto, 'clientHeight', {
      configurable: true,
      get(): number {
        return FrontEndCoverage.LAYOUT_HEIGHT;
      },
    });
    proto.getBoundingClientRect = (): DOMRect => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: FrontEndCoverage.LAYOUT_WIDTH,
      bottom: FrontEndCoverage.LAYOUT_HEIGHT,
      width: FrontEndCoverage.LAYOUT_WIDTH,
      height: FrontEndCoverage.LAYOUT_HEIGHT,
      toJSON(): Record<string, number> {
        return {
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          width: FrontEndCoverage.LAYOUT_WIDTH,
          height: FrontEndCoverage.LAYOUT_HEIGHT,
        };
      },
    });
  }

  /**
   * A looping animation keeps React `act` from finishing. Each callback still runs a few frames
   * so a scene can draw, then the loop stops.
   */
  static stubAnimation(): void {
    const host = globalThis as Record<string, unknown>;
    if (host.xnuAnimationStub === true) return;
    host.xnuAnimationStub = true;
    const counts = new WeakMap<FrameRequestCallback, number>();
    const timers = new Map<number, ReturnType<typeof setTimeout>>();
    let next = 1;
    const raf = (callback: FrameRequestCallback): number => {
      const seen = counts.get(callback) ?? 0;
      if (seen >= FrontEndCoverage.ANIMATION_FRAMES) return 0;
      counts.set(callback, seen + 1);
      const id = next;
      next += 1;
      const timer = setTimeout(() => {
        timers.delete(id);
        callback(performance.now());
      }, FrontEndCoverage.ANIMATION_FRAME_MS);
      timers.set(id, timer);
      return id;
    };
    const cancel = (id: number): void => {
      const timer = timers.get(id);
      if (timer !== undefined) clearTimeout(timer);
      timers.delete(id);
    };
    host.requestAnimationFrame = raf;
    host.cancelAnimationFrame = cancel;
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame = raf;
      window.cancelAnimationFrame = cancel;
    }
  }

  /** happy-dom never delivers intersection, so scenes below the fold never start. */
  static stubIntersection(): void {
    const host = globalThis as Record<string, unknown>;
    if (host.xnuIntersectionStub === true) return;
    host.xnuIntersectionStub = true;
    const CoverageIntersectionObserver = function CoverageIntersectionObserver(
      this: IntersectionObserver,
      callback: IntersectionObserverCallback,
    ): IntersectionObserver {
      return {
        observe(target: Element): void {
          callback([{
            isIntersecting: true,
            target,
            intersectionRatio: 1,
            time: 0,
            boundingClientRect: target.getBoundingClientRect(),
            intersectionRect: target.getBoundingClientRect(),
            rootBounds: null,
          }], this);
        },
        disconnect(): void {},
        unobserve(): void {},
        takeRecords(): IntersectionObserverEntry[] {
          return [];
        },
        root: null,
        rootMargin: '0px',
        thresholds: [0],
      };
    };
    host.IntersectionObserver = CoverageIntersectionObserver;
    if (typeof window !== 'undefined') {
      window.IntersectionObserver = (
        CoverageIntersectionObserver as unknown as typeof IntersectionObserver
      );
    }
  }

  /** happy-dom has no canvas; Three.js and the 2D labels need a stand-in context. */
  static stubCanvas(): void {
    if (typeof HTMLCanvasElement === 'undefined') return;
    const proto = HTMLCanvasElement.prototype as HTMLCanvasElement & {
      xnuCanvasStub?: boolean;
    };
    if (proto.xnuCanvasStub) return;
    proto.xnuCanvasStub = true;
    proto.getContext = ((type: string) => {
      if (type === '2d') return FrontEndCoverage.canvas2d();
      if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
        return FrontEndCoverage.canvasGl();
      }
      return null;
    }) as HTMLCanvasElement['getContext'];
  }

  private static canvas2d(): CanvasRenderingContext2D {
    const noop = (): void => undefined;
    return {
      fillStyle: '#000',
      font: '',
      textAlign: 'start',
      fillRect: noop,
      clearRect: noop,
      fillText: noop,
      measureText: (text: string) => ({ width: text.length * 8 }),
      getImageData: (_x: number, _y: number, width: number, height: number) => ({
        data: new Uint8ClampedArray(Math.max(width, 1) * Math.max(height, 1) * 4),
        width,
        height,
      }),
      createImageData: (width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4),
        width,
        height,
      }),
      putImageData: noop,
      drawImage: noop,
      save: noop,
      restore: noop,
      translate: noop,
      scale: noop,
      rotate: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      ellipse: noop,
      fill: noop,
      stroke: noop,
      clip: noop,
      setTransform: noop,
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop }),
    } as unknown as CanvasRenderingContext2D;
  }

  private static canvasGl(): WebGLRenderingContext {
    const noop = (): void => undefined;
    const constants: Record<string, number> = {
      VERSION: 0x1F02,
      VENDOR: 0x1F00,
      RENDERER: 0x1F01,
      SHADING_LANGUAGE_VERSION: 0x8B8C,
      MAX_TEXTURE_SIZE: 0x0D33,
      MAX_CUBE_MAP_TEXTURE_SIZE: 0x851C,
      MAX_VIEWPORT_DIMS: 0x0D3A,
      ALIASED_LINE_WIDTH_RANGE: 0x846E,
      ALIASED_POINT_SIZE_RANGE: 0x846D,
      FRAMEBUFFER_COMPLETE: 0x8CD5,
      ACTIVE_UNIFORMS: 0x8B86,
      ACTIVE_ATTRIBUTES: 0x8B89,
    };
    const target: Record<string, unknown> = {
      ...constants,
      drawingBufferWidth: 300,
      drawingBufferHeight: 150,
      getExtension: () => ({ loseContext: () => undefined }),
      getParameter: (parameter: number) => {
        if (parameter === constants.VERSION || parameter === constants.VENDOR
          || parameter === constants.RENDERER
          || parameter === constants.SHADING_LANGUAGE_VERSION) {
          return 'WebGL 2.0';
        }
        if (parameter === constants.MAX_VIEWPORT_DIMS) return new Int32Array([16384, 16384]);
        if (parameter === constants.ALIASED_LINE_WIDTH_RANGE
          || parameter === constants.ALIASED_POINT_SIZE_RANGE) {
          return new Float32Array([1, 1024]);
        }
        if (parameter === constants.MAX_TEXTURE_SIZE
          || parameter === constants.MAX_CUBE_MAP_TEXTURE_SIZE) {
          return 16384;
        }
        return 16;
      },
      getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
      getContextAttributes: () => ({ alpha: true, antialias: true, depth: true }),
      getSupportedExtensions: () => [],
      createShader: () => ({}),
      createProgram: () => ({}),
      createBuffer: () => ({}),
      createTexture: () => ({}),
      createFramebuffer: () => ({}),
      createRenderbuffer: () => ({}),
      getShaderParameter: () => true,
      getProgramParameter: (_program: unknown, name: number) => (
        name === constants.ACTIVE_UNIFORMS || name === constants.ACTIVE_ATTRIBUTES ? 0 : true
      ),
      getShaderInfoLog: () => '',
      getProgramInfoLog: () => '',
      getUniformLocation: () => ({}),
      getAttribLocation: () => 0,
      isContextLost: () => false,
      checkFramebufferStatus: () => constants.FRAMEBUFFER_COMPLETE,
      getError: () => 0,
    };
    return new Proxy(target, {
      get(object, property) {
        if (property in object) return object[property as string];
        if (typeof property === 'string' && property === property.toUpperCase()) return 0;
        return noop;
      },
    }) as unknown as WebGLRenderingContext;
  }

  /** TimeStage plays only when the visitor has not asked for reduced motion. */
  static stubMatchMedia(): void {
    if (typeof window === 'undefined') return;
    const current = window.matchMedia?.bind(window);
    window.matchMedia = (query: string): MediaQueryList => {
      if (query.includes('prefers-reduced-motion')) {
        return {
          matches: false,
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        } as MediaQueryList;
      }
      if (current) return current(query);
      return {
        matches: query.includes('pointer: fine'),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      } as MediaQueryList;
    };
  }

  static stubMedia(): void {
    // happy-dom exposes getVideoTracks and getAudioTracks but lacks getTracks.
    const { MediaStream: Stream } = window;
    if (typeof Stream.prototype.getTracks !== 'function') {
      Object.defineProperty(Stream.prototype, 'getTracks', {
        configurable: true,
        value(this: MediaStream): MediaStreamTrack[] {
          return [...this.getAudioTracks(), ...this.getVideoTracks()];
        },
      });
    }
    function stream(): MediaStream {
      return document.createElement('canvas').captureStream();
    }
    function PeerConnection(this: {
      signalingState: string;
      iceConnectionState: string;
      connectionState: string;
      currentRemoteDescription: { type: string; sdp: string } | null;
      ontrack: ((event: { streams: MediaStream[] }) => void) | null;
      onicecandidate: ((event: { candidate: { candidate: string } | null }) => void) | null;
      oniceconnectionstatechange: (() => void) | null;
      onconnectionstatechange: (() => void) | null;
      close: () => void;
      addTrack: () => void;
      createOffer: () => Promise<{ type: string; sdp: string }>;
      createAnswer: () => Promise<{ type: string; sdp: string }>;
      setLocalDescription: () => Promise<void>;
      setRemoteDescription: (description: { type: string; sdp: string }) => Promise<void>;
      addIceCandidate: () => Promise<void>;
    }) {
      this.signalingState = 'stable';
      this.iceConnectionState = 'new';
      this.connectionState = 'new';
      this.currentRemoteDescription = null;
      this.ontrack = null;
      this.onicecandidate = null;
      this.oniceconnectionstatechange = null;
      this.onconnectionstatechange = null;
      this.close = () => { this.signalingState = 'closed'; };
      this.addTrack = () => {
        this.connectionState = 'connected';
        this.iceConnectionState = 'connected';
        this.ontrack?.({ streams: [stream()] });
        this.onicecandidate?.({ candidate: { candidate: 'candidate:coverage' } });
        this.onicecandidate?.({ candidate: null });
        this.oniceconnectionstatechange?.();
        this.onconnectionstatechange?.();
      };
      this.createOffer = () => Promise.resolve({ type: 'offer', sdp: 'v=0' });
      this.createAnswer = () => Promise.resolve({ type: 'answer', sdp: 'v=0' });
      this.setLocalDescription = () => {
        this.signalingState = 'have-local-offer';
        return Promise.resolve();
      };
      this.setRemoteDescription = (description) => {
        this.currentRemoteDescription = description;
        this.signalingState = 'stable';
        return Promise.resolve();
      };
      this.addIceCandidate = () => Promise.resolve();
    }
    function Recorder(this: {
      ondataavailable: ((event: { data: Blob }) => void) | null;
      onstop: (() => void) | null;
      start: () => void;
      stop: () => void;
    }) {
      this.ondataavailable = null;
      this.onstop = null;
      this.start = () => {
        this.ondataavailable?.({ data: new Blob(['coverage'], { type: 'video/webm' }) });
      };
      this.stop = () => { this.onstop?.(); };
    }
    Object.defineProperty(globalThis, 'RTCPeerConnection', {
      configurable: true,
      writable: true,
      value: PeerConnection,
    });
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true,
      writable: true,
      value: Recorder,
    });
    Object.defineProperty(globalThis, 'MediaStream', {
      configurable: true,
      writable: true,
      value: Stream,
    });
    if (typeof navigator !== 'undefined') {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: () => Promise.resolve(stream()) },
      });
    }
  }

  private static readonly blockedControls = new Set([
    'Liberar registro',
    'Consentir gravação',
    'Consent to recording',
    'Gravar',
    'Record',
    'Apagar gravação',
    'Delete recording',
    'EN',
    'PT',
    'Sair',
    'Sign out',
    'Sair sem salvar',
    'Leave without saving',
    'Fechar',
    'Close',
    'Cancelar',
    'Cancel',
  ]);

  private static readonly fieldSamples = ['0', '10', '250', '2'];

  static async pause(ms: number): Promise<void> {
    await new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  static async waitUntilSettled(
    host: HTMLElement,
    act: typeof import('react').act,
    timeoutMs = 2500,
    started = Date.now(),
    previous = '',
  ): Promise<void> {
    const text = host.textContent ?? '';
    const awaitingPaint = text.trim() === '' && Date.now() - started < 600;
    const waiting = FrontEndCoverage.openRequests > 0;
    const busy = waiting
      || host.querySelector('[aria-busy="true"]') !== null
      || awaitingPaint
      || /Abrindo|Carregando|Loading/u.test(text);
    const limit = waiting ? Math.max(timeoutMs, FrontEndCoverage.REQUEST_TIMEOUT_MS) : timeoutMs;
    if ((!busy && text === previous) || Date.now() - started >= limit) {
      return;
    }
    await act(async () => {
      await FrontEndCoverage.pause(50);
    });
    await FrontEndCoverage.waitUntilSettled(host, act, timeoutMs, started, busy ? '' : text);
  }

  /** Waits until the host shows the expected text, or the timeout ends. */
  static async waitUntilText(
    host: HTMLElement,
    act: typeof import('react').act,
    pattern: RegExp,
    timeoutMs = 20000,
    started = Date.now(),
  ): Promise<void> {
    if (pattern.test(host.textContent ?? '')) return;
    if (Date.now() - started >= timeoutMs) throw new Error(`Missing text matching ${pattern}`);
    await act(async () => {
      await FrontEndCoverage.pause(50);
    });
    await FrontEndCoverage.waitUntilText(host, act, pattern, timeoutMs, started);
  }

  /** Waits until the host contains the selector, or the timeout ends. */
  static async waitUntilSelector(
    host: HTMLElement,
    act: typeof import('react').act,
    selector: string,
    timeoutMs = 20000,
    started = Date.now(),
  ): Promise<void> {
    if (host.querySelector(selector) !== null) return;
    if (Date.now() - started >= timeoutMs) throw new Error(`Missing selector ${selector}`);
    await act(async () => {
      await FrontEndCoverage.pause(50);
    });
    await FrontEndCoverage.waitUntilSelector(host, act, selector, timeoutMs, started);
  }

  /** Submit as a scripted browser does; HappyDOM otherwise reports the form as its submitter. */
  static submit(form: HTMLFormElement): void {
    const controls = [...form.elements].filter(
      (node): node is HTMLButtonElement | HTMLInputElement => (
        node.tagName === 'BUTTON' || node.tagName === 'INPUT'
      ),
    );
    const submitters = controls.filter((node) => (
      node.form === form && (node.type === 'submit' || node.type === 'image')
    ));
    const submitter = submitters.find((node) => !node.disabled && !node.closest('noscript'));
    if (submitter) {
      form.requestSubmit(submitter);
      return;
    }
    const implicit = controls.some((node) => (
      node.tagName === 'INPUT' && !node.disabled && !node.closest('noscript')
      && /^(text|search|email|password|url|tel|number|date|month|week|time|datetime-local)$/u.test(node.type)
    ));
    // Only an active text-like input offers implicit submission in a scripted browser.
    if (submitters.length > 0 || !implicit || (!form.noValidate && !form.checkValidity())) return;
    const Submit = form.ownerDocument.defaultView?.SubmitEvent ?? window.SubmitEvent;
    form.dispatchEvent(new Submit('submit', { bubbles: true, cancelable: true, submitter: null }));
  }

  static async interact(
    host: HTMLElement,
    act: typeof import('react').act,
    clicks = 20,
  ): Promise<void> {
    await FrontEndCoverage.waitUntilSettled(host, act);
    await FrontEndCoverage.exerciseHost(host, act, clicks);
    await FrontEndCoverage.waitUntilSettled(host, act);
  }

  private static sampleFor(
    field: HTMLInputElement | HTMLTextAreaElement,
    fallback: string,
  ): string {
    const label = field.getAttribute('aria-label') ?? '';
    const key = `${field.name} ${field.id} ${label}`.toLowerCase();
    if (field instanceof HTMLInputElement) {
      if (field.type === 'email' || key.includes('email')) return 'member@example.test';
      if (field.type === 'password' || key.includes('password') || key.includes('senha')) {
        return 'correct horse battery';
      }
      if (field.type === 'date' || key.includes('day') || key.includes('data')) return '2026-12-20';
      if (field.type === 'time' || key.includes('time') || key.includes('hora')) return '08:00';
      if (field.type === 'number') return fallback === '0' ? '10' : fallback;
      if (field.type === 'url') return 'https://example.test';
    }
    if (key.includes('analito') || key.includes('analyte')) return 'Testosterona total';
    if (key.includes('unidade') || key.includes('unit')) return 'ng/dL';
    if (key.includes('valor') || key.includes('value')) return '612';
    if (key.includes('motivo') || key.includes('reason') || key.includes('nota')) {
      return 'coverage reason for the desk';
    }
    return fallback;
  }

  static writeField(field: HTMLInputElement | HTMLTextAreaElement, value: string): void {
    const prototype = Object.getPrototypeOf(field);
    const setter = prototype && typeof prototype === 'object'
      ? Object.getOwnPropertyDescriptor(prototype, 'value')?.set
      : undefined;
    if (!setter) throw new Error('Missing input value setter.');
    const previous = field.value;
    const trackerKey = '_valueTracker';
    if (trackerKey in field) {
      const tracker = field[trackerKey];
      if (tracker && typeof tracker === 'object' && 'setValue' in tracker
        && typeof tracker.setValue === 'function') {
        tracker.setValue(previous === value ? `${value} ` : previous);
      }
    }
    setter.call(field, value);
    const EventCtor = field.ownerDocument.defaultView?.Event ?? Event;
    field.dispatchEvent(new EventCtor('input', { bubbles: true }));
    field.dispatchEvent(new EventCtor('change', { bubbles: true }));
  }

  private static controlName(node: Element): string {
    return [
      node.textContent?.trim() ?? '',
      node.getAttribute('aria-label') ?? '',
      node.getAttribute('title') ?? '',
    ].filter(Boolean).join(' ');
  }

  private static blocked(node: Element): boolean {
    if (node.closest('noscript')) return true;
    const name = FrontEndCoverage.controlName(node);
    if (FrontEndCoverage.blockedControls.has(node.textContent?.trim() ?? '')) return true;
    if (FrontEndCoverage.blockedControls.has(node.getAttribute('aria-label') ?? '')) return true;
    if (/\b(Sair|Sign out|Log out|Fechar|Close|Cancelar|Cancel)\b/iu.test(name)) return true;
    return /Excluir peso|Delete weight|Remover foto|Remove photo/iu.test(name);
  }

  private static clickRank(node: Element): number {
    const name = FrontEndCoverage.controlName(node);
    if (/Confirmar|Confirm|Salvar|Save|Adicionar|Registrar|Publicar|Publish|Proveni|Provenance|Abrir|Editar|Edit/iu.test(name)) {
      return 0;
    }
    if (/Rejeitar|Reject|Excluir|Delete|Arquivar|Archive|Descartar|Retire/iu.test(name)) {
      return 2;
    }
    return 1;
  }

  private static async chooseComboboxes(
    host: HTMLElement,
    act: typeof import('react').act,
  ): Promise<void> {
    const boxes = [...host.querySelectorAll('[role="combobox"]')]
      .filter((node) => !node.closest('noscript')).slice(0, 12);
    await FrontEndCoverage.each(boxes, async (node) => {
      const box = node as HTMLInputElement;
      await act(async () => {
        box.focus();
        box.click();
      });
      await act(async () => {
        await FrontEndCoverage.pause(5);
      });
      const option = [...host.querySelectorAll('[role="option"]')].find((choice) => (
        !choice.closest('noscript') && (choice.getAttribute('data-value') ?? '') !== ''
      )) as HTMLElement | undefined;
      if (!option) return;
      await act(async () => {
        option.click();
      });
    });
  }

  private static click(node: Element): void {
    if (node.closest('noscript')) return;
    if (node instanceof HTMLElement) node.click();
    else node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }

  private static async clickNewControls(
    host: HTMLElement,
    act: typeof import('react').act,
    budget: number,
  ): Promise<void> {
    await FrontEndCoverage.clickNextControl(host, act, budget, new Set<Element>(), '');
  }

  private static async clickNextControl(
    host: HTMLElement,
    act: typeof import('react').act,
    left: number,
    seen: Set<Element>,
    opened: string,
  ): Promise<void> {
    if (left <= 0) return;
    const next = [...host.querySelectorAll('button, [role="button"], [role="option"]')]
      .filter((node) => !seen.has(node) && !FrontEndCoverage.blocked(node))
      .sort((first, second) => (
        FrontEndCoverage.clickRank(first) - FrontEndCoverage.clickRank(second)
      ))
      .at(0);
    if (!next) return;
    seen.add(next);
    let nextOpened = opened;
    await act(async () => {
      FrontEndCoverage.click(next);
    });
    await act(async () => {
      await FrontEndCoverage.pause(5);
    });
    const dialog = host.querySelector('[role="dialog"]');
    const title = dialog?.querySelector('h2')?.textContent ?? '';
    if (dialog && title !== opened) {
      nextOpened = title;
      await FrontEndCoverage.chooseComboboxes(host, act);
      const dialogForm = dialog.querySelector('form');
      if (dialogForm instanceof HTMLFormElement) {
        await act(async () => {
          FrontEndCoverage.submit(dialogForm);
        });
        await act(async () => {
          await FrontEndCoverage.pause(40);
        });
      }
    }
    if (!host.querySelector('[role="dialog"]')) nextOpened = '';
    await FrontEndCoverage.clickNextControl(host, act, left - 1, seen, nextOpened);
  }

  private static async exerciseHost(
    host: HTMLElement,
    act: typeof import('react').act,
    clicks = 20,
  ): Promise<void> {
    await FrontEndCoverage.each(FrontEndCoverage.fieldSamples, async (sample) => {
      await act(async () => {
        host.querySelectorAll('input, textarea, select').forEach((node) => {
          const field = node as HTMLInputElement;
          if (field.closest('noscript')) return;
          if (field.type === 'hidden' || field.type === 'search'
            || field.getAttribute('role') === 'combobox') return;
          if (field.type === 'checkbox' || field.type === 'radio') field.click();
          else if (field.type === 'file') {
            const file = new File(['coverage'], 'exame.pdf', { type: 'application/pdf' });
            Object.defineProperty(field, 'files', { configurable: true, value: [file] });
            field.dispatchEvent(new Event('change', { bubbles: true }));
          } else if (field instanceof HTMLSelectElement) {
            const option = field.options[Math.min(1, field.options.length - 1)];
            if (option) field.value = option.value;
            field.dispatchEvent(new Event('change', { bubbles: true }));
          } else if (field.type === 'range') {
            const next = field.max !== '' ? field.max : '2';
            field.value = next;
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.dispatchEvent(new Event('change', { bubbles: true }));
          } else FrontEndCoverage.writeField(field, FrontEndCoverage.sampleFor(field, sample));
        });
      });
    });
    await FrontEndCoverage.chooseComboboxes(host, act);
    const rows = [...host.querySelectorAll('tr.cursor-pointer')].slice(0, 6);
    await FrontEndCoverage.each(rows, async (node) => {
      await act(async () => {
        FrontEndCoverage.click(node);
      });
      await act(async () => {
        await FrontEndCoverage.pause(5);
      });
    });
    const tabs = [...host.querySelectorAll('[role="tab"], summary, [role="listbox"] button')]
      .slice(0, 16);
    await FrontEndCoverage.each(tabs, async (node) => {
      await act(async () => {
        FrontEndCoverage.click(node);
      });
    });
    const marked = [...host.querySelectorAll('[data-testid]')].slice(0, 48);
    await FrontEndCoverage.each(marked, async (node) => {
      if (!(node instanceof HTMLElement) || FrontEndCoverage.blocked(node)) return;
      if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) return;
      const testId = node.getAttribute('data-testid') ?? '';
      if (/retire|delete|excluir|discard|revoke|withdraw/iu.test(testId)) return;
      await act(async () => {
        node.click();
      });
    });
    await FrontEndCoverage.clickNewControls(host, act, Math.max(clicks, 36));
    await FrontEndCoverage.chooseComboboxes(host, act);
    const forms = [...host.querySelectorAll('form')].slice(0, 4);
    await FrontEndCoverage.each(forms, async (node) => {
      await act(async () => {
        FrontEndCoverage.submit(node as HTMLFormElement);
      });
      await act(async () => {
        await FrontEndCoverage.pause(40);
      });
    });
    await FrontEndCoverage.clickNewControls(host, act, Math.max(clicks, 24));
  }

  /**
   * Awaits async Server Components in a tree. A client root cannot render those
   * functions, so the coverage paint would otherwise stay empty.
   */
  static async resolveServerTree(
    node: ReactNode,
    wrappers: readonly unknown[] = [],
    depth = 0,
  ): Promise<ReactNode> {
    if (depth > FrontEndCoverage.SERVER_TREE_DEPTH) throw new Error('Server tree is too deep.');
    const resolve = (child: ReactNode) => (
      FrontEndCoverage.resolveServerTree(child, wrappers, depth + 1)
    );
    if (Array.isArray(node)) return Promise.all(node.map(resolve));
    if (!isValidElement<{ children?: ReactNode; scene?: ReactNode }>(node)) return node;
    if (FrontEndCoverage.isServerComponent(node.type, wrappers)) {
      return resolve(await node.type(node.props));
    }
    const { children, scene } = node.props;
    if (children === undefined && scene === undefined) return node;
    const slots = scene === undefined ? {} : { scene: await resolve(scene) };
    if (children === undefined) return cloneElement(node, slots);
    const nested = await resolve(children);
    return Array.isArray(nested)
      ? cloneElement(node, slots, ...nested)
      : cloneElement(node, slots, nested);
  }

  private static isServerComponent(
    component: unknown,
    wrappers: readonly unknown[],
  ): component is (props: unknown) => ReactNode {
    return typeof component === 'function'
      && (component.constructor.name === 'AsyncFunction' || wrappers.includes(component));
  }

  private static async each<T>(items: T[], visit: (item: T) => Promise<void>): Promise<void> {
    const [head, ...tail] = items;
    if (head === undefined) return;
    await visit(head);
    await FrontEndCoverage.each(tail, visit);
  }
}
