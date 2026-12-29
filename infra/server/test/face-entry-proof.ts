import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

type Ports = {
  url: string;
  password: string;
  code: () => Promise<string>;
  /** The titles of the messages that the mail program has. */
  mail: () => string[];
};

const device = 'Celular do ensaio';

/**
 * 047: a virtual device registers, enters, and is removed, against the real panel. The page starts
 * in an open session, and ends without one.
 */
export default class FaceEntryProof {
  static async run(page: Page, {
    url, password, code, mail,
  }: Ports): Promise<void> {
    const tools = await page.context().newCDPSession(page);
    await tools.send('WebAuthn.enable');
    const { authenticatorId } = await tools.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    const alert = page.getByRole('alert');
    const face = page.getByRole('button', { name: 'Entrar com o rosto', exact: true });
    const stream = page.locator('#stream');
    const meets = async (name: string) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0]!.html.slice(0, 160)}`))
        .toEqual([]);
      expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), name).toBe(true);
    };

    // nginx lets thirty questions of entry pass in a minute, and this goes faster than a person.
    const breathe = () => page.waitForTimeout(20_000);
    await breathe();

    // FR-002: the wrong password registers nothing. The right one puts the device in the list.
    await page.goto(`${url}/conta`);
    const add = async (typed: string) => {
      await page.getByLabel('Nome do aparelho').fill(device);
      await page.getByLabel('Senha do painel').fill(typed);
      await page.getByLabel('Código para cadastrar').fill(await code());
      await page.getByRole('button', { name: 'Cadastrar este aparelho' }).click();
    };
    await expect(page.getByText('Nenhum aparelho cadastrado.')).toBeVisible();
    await add('not the password');
    await expect(alert).toContainText('incorreto');
    await add(password);
    await expect(page.getByRole('button', { name: `Remover ${device}` })).toBeVisible();
    await meets('account');

    // FR-001: one press, and the screen that was asked for. The drill sees what the policy refuses.
    await page.context().clearCookies();
    const asked = async () => {
      await page.goto('about:blank');
      await page.goto(`${url}/#servidor`);
      await expect(face).toBeVisible();
    };
    await asked();
    await meets('entry');
    await face.focus();
    await page.keyboard.press('Enter');
    await expect(stream).toHaveText('Ao vivo', { timeout: 30_000 });
    await expect(page.getByRole('heading', { level: 1, name: 'Servidor', exact: true })).toBeVisible();

    // AC-003.1: a device that does not know the person opens nothing. The password is still there.
    await page.context().clearCookies();
    await asked();
    await tools.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
    await face.click();
    await expect(alert).toContainText('não confirmou quem você é');
    await expect(page.getByLabel('Senha', { exact: true })).toBeVisible();
    await tools.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });

    // AC-001.3: a browser that cannot ask a device shows the password only.
    const old = await page.context().newPage();
    await old.addInitScript(() => { Reflect.deleteProperty(window, 'PublicKeyCredential'); });
    await old.goto(url);
    await expect(old.getByRole('button', { name: 'Entrar com senha' })).toBeVisible();
    await expect(old.getByRole('button', { name: 'Entrar com o rosto' })).toBeHidden();
    await old.close();

    await breathe();
    // AC-004.1: the session that the device opened ends with it, and the device opens no other.
    await face.click();
    await expect(stream).toHaveText('Ao vivo', { timeout: 30_000 });
    await page.goto(`${url}/conta`);
    await page.getByRole('button', { name: `Remover ${device}` }).click();
    await expect(face).toBeVisible();
    await face.click();
    await expect(alert).toContainText('não aceitou este aparelho');

    // FR-007: both messages are with the mail program.
    await expect.poll(() => mail().filter((title) => title.includes('aparelho')).sort(), { timeout: 30_000 })
      .toEqual(['Um aparelho novo entra no painel do servidor', 'Um aparelho saiu do painel do servidor']);
    await tools.send('WebAuthn.disable');
    await tools.detach();
  }
}
