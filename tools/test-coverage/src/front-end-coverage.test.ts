import { describe, expect, test } from 'bun:test';
import { createElement, useState } from 'react';
import FrontEndCoverage from '../front-end-coverage.ts';

async function ServerLabel({ text }: { text: string }) {
  return createElement('p', null, text);
}

function ClientLabel() {
  const [text] = useState('cliente');
  return createElement('p', null, text);
}

describe('024/FR-006 coverage renderer', () => {
  test('024/AC-006.2 waits for an open request before a page counts as settled', async () => {
    FrontEndCoverage.ensureDom();
    const { act } = await import('react');
    const host = document.createElement('div');
    host.textContent = 'antes';
    const answered = FrontEndCoverage.track(async () => {
      await FrontEndCoverage.pause(400);
      host.textContent = 'depois';
    });
    await FrontEndCoverage.waitUntilSettled(host, act, 100);
    expect(host.textContent).toBe('depois');
    await answered;
    const refused = FrontEndCoverage.track(() => Promise.reject(new Error('refused')));
    await expect(refused).rejects.toThrow('refused');
    const started = Date.now();
    await FrontEndCoverage.waitUntilSettled(host, act);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test('024/T-007 024/AC-006.2 provides a playable video stream to attendance pages', async () => {
    FrontEndCoverage.ensureDom();
    const video = document.createElement('video');
    const local = await navigator.mediaDevices.getUserMedia({ video: true });
    video.srcObject = local;
    const [track] = local.getVideoTracks();
    if (!track) throw new Error('Expected one live video track.');
    expect(video.srcObject).toBe(local);
    expect(local.getTracks()).toEqual([track]);
    expect(track.readyState).toBe('live');
    track.stop();
    expect(track.readyState).toBe('ended');
  });

  test('024/T-007 024/AC-006.2 activates interactive SVG controls without an HTML click method', async () => {
    FrontEndCoverage.ensureDom();
    const { act } = await import('react');
    const host = document.createElement('div');
    const chart = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    chart.setAttribute('role', 'button');
    chart.addEventListener('click', () => chart.setAttribute('aria-pressed', 'true'));
    host.append(chart);
    await FrontEndCoverage.interact(host, act);
    expect(chart.getAttribute('aria-pressed')).toBe('true');
  });

  test('024/T-007 024/AC-006.2 fails on missing text, absent selectors and rejected actions', async () => {
    FrontEndCoverage.ensureDom();
    const { act } = await import('react');
    const host = document.createElement('div');
    await expect(FrontEndCoverage.waitUntilText(host, act, /published/u, 0)).rejects
      .toThrow('published');
    await expect(FrontEndCoverage.waitUntilSelector(host, act, 'main', 0)).rejects
      .toThrow('main');
    const button = document.createElement('button');
    button.click = () => { throw new Error('Failed action'); };
    host.append(button);
    await expect(FrontEndCoverage.interact(host, act)).rejects.toThrow('Failed action');
  });

  test('024/T-007 024/AC-006.2 propagates rejected server components', async () => {
    async function Rejected(): Promise<never> {
      throw new Error('Failed server component');
    }
    await expect(FrontEndCoverage.resolveServerTree(createElement(Rejected))).rejects
      .toThrow('Failed server component');
  });

  test('024/T-007 024/AC-006.2 resolves async content in a synchronous server slot', async () => {
    function Opening() {
      return createElement(ServerLabel, { text: 'Published' });
    }
    function Sheet({ scene }: { scene: React.ReactNode }) {
      return createElement('header', null, scene);
    }
    const view = createElement(Sheet, { scene: createElement(Opening) });
    const element = await FrontEndCoverage.resolveServerTree(view, [Opening]);
    const { renderToStaticMarkup } = await import('react-dom/server');
    expect(renderToStaticMarkup(element)).toBe('<header><p>Published</p></header>');
  });

  test('024/AC-006.2 resolves an async Server Component before paint', async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const resolved = await FrontEndCoverage.resolveServerTree(
      createElement(ServerLabel, { text: 'BPC-157' }),
    );
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(resolved);
    });
    expect(host.textContent).toContain('BPC-157');
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  test('024/AC-006.2 keeps a client component that needs the React dispatcher', async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const resolved = await FrontEndCoverage.resolveServerTree(
      createElement(ClientLabel),
    );
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(resolved);
    });
    expect(host.textContent).toContain('cliente');
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  test('024/AC-006.2 submits an enabled owned control with its actual form data', () => {
    FrontEndCoverage.ensureDom();
    const form = document.createElement('form');
    form.innerHTML = '<input name="q" value="published"><button disabled name="send" value="disabled">Disabled</button><button name="send" value="chosen">Apply</button>';
    let fields: [string, FormDataEntryValue][] = [];
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      fields = [...new FormData(form, (event as SubmitEvent).submitter as HTMLButtonElement)];
    });
    FrontEndCoverage.submit(form);
    expect(fields).toEqual([['q', 'published'], ['send', 'chosen']]);
  });

  test('024/AC-006.2 implicit submission has a null submitter and preserves validation', () => {
    FrontEndCoverage.ensureDom();
    const form = document.createElement('form');
    form.innerHTML = '<input name="q" required>';
    const events: (HTMLElement | null)[] = [];
    let fields: [string, FormDataEntryValue][] = [];
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const { submitter } = event as SubmitEvent;
      events.push(submitter);
      fields = [...new FormData(form, submitter as HTMLButtonElement | null)];
    });
    FrontEndCoverage.submit(form);
    expect(events).toEqual([]);
    (form.elements.namedItem('q') as HTMLInputElement).value = 'published';
    FrontEndCoverage.submit(form);
    expect(events).toEqual([null]);
    expect(fields).toEqual([['q', 'published']]);
  });

  test('024/AC-006.2 the scripted coverage walk leaves native-only noscript controls inactive', async () => {
    FrontEndCoverage.ensureDom();
    const { act } = await import('react');
    const host = document.createElement('div');
    const form = document.createElement('form');
    const scriptButton = document.createElement('button');
    scriptButton.type = 'button';
    scriptButton.textContent = 'Choose';
    const plain = document.createElement('noscript');
    const select = document.createElement('select');
    select.innerHTML = '<option value="all">All</option><option value="one">One</option>';
    const apply = document.createElement('button');
    apply.type = 'submit';
    apply.textContent = 'Apply native filters';
    plain.append(select, apply);
    form.append(scriptButton, plain);
    host.append(form);
    let scriptClicks = 0;
    let nativeClicks = 0;
    let submissions = 0;
    scriptButton.addEventListener('click', () => { scriptClicks += 1; });
    apply.addEventListener('click', () => { nativeClicks += 1; });
    form.addEventListener('submit', (event) => { event.preventDefault(); submissions += 1; });
    await FrontEndCoverage.interact(host, act);
    expect(scriptClicks).toBeGreaterThan(0);
    expect(nativeClicks).toBe(0);
    expect(submissions).toBe(0);
    expect(select.value).toBe('all');
  });

  test('024/AC-006.2 does not invent an implicit action without an editable submit input', () => {
    FrontEndCoverage.ensureDom();
    const form = document.createElement('form');
    form.innerHTML = '<input type="hidden" name="native_fields" value="categoria"><button type="button">Choose</button><noscript>Apply without JavaScript</noscript>';
    let submissions = 0;
    form.addEventListener('submit', (event) => { event.preventDefault(); submissions += 1; });
    FrontEndCoverage.submit(form);
    expect(submissions).toBe(0);
  });
});
