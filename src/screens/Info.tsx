import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Page, Section } from '../components/ui';
import { Logo } from '../components/Logo';
import { SUPPORT_EMAIL, supportMail } from '../config';

// The pages a public app needs: privacy policy, about/credits, and help with
// bArIsta's AI key. The privacy policy describes what the app really does;
// update it (and its date) whenever that changes.

export const PRIVACY_UPDATED = '12 December 2026';

const Prose = ({ children }: { children: ReactNode }) => <div className="prose card">{children}</div>;

const Contact = () =>
  SUPPORT_EMAIL ? <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> : <>the email address on BrewTheory’s Google Play listing</>;

export const Privacy = () => (
  <Page title="Privacy" back>
    <Prose>
      <p className="small muted">Last updated {PRIVACY_UPDATED}</p>
      <p><strong>In short:</strong> your coffee log stays on your phone. There’s no BrewTheory account and no BrewTheory server, so the developer can’t see your data. No ads, no analytics, no tracking, and nothing is sold.</p>

      <h3>What BrewTheory stores, and where</h3>
      <p>Everything you enter (beans, brews, tastings, kit, café visits and notes) is stored in the app’s own storage on your device. It doesn’t leave your device unless you use one of the optional features below.</p>

      <h3>Location (optional)</h3>
      <p>Only if you tap “Use my location” on a café tasting. The spot is saved with that tasting, on your device, and used to show it on a map.</p>

      <h3>Google Drive backup (optional)</h3>
      <p>If you connect Google Drive, you sign in with Google and BrewTheory asks only for access to its own hidden app folder in your Drive (the <code>drive.appdata</code> permission). Your backup is saved there, in <em>your</em> Drive. BrewTheory can’t see any of your other files. You can disconnect and delete the backup at any time in Settings.</p>

      <h3>bArIsta’s AI (optional)</h3>
      <p>The AI features only work with your own OpenRouter API key, which you add in Settings. The key is kept only on your device and is only ever sent to OpenRouter.</p>
      <p>When you use an AI feature, the details it needs are sent to <a href="https://openrouter.ai" target="_blank" rel="noreferrer">OpenRouter</a> and the AI provider it routes to:</p>
      <ul>
        <li>Scanning a bag: the photo of the bag (made smaller first), and the coffee’s name to look up the roaster’s page.</li>
        <li>Starting recipe, refine, dial-in help and bean ideas: the bean’s details; your brewers, grinder and recipes; your recent brews of that coffee and your best brews of others, with their ratings and notes; bArIsta’s earlier advice and ideas for that coffee, with your answers; and anything you tick in the cupboard.</li>
      </ul>
      <p>BrewTheory asks OpenRouter to use only providers that don’t keep your data. OpenRouter’s own privacy policy applies to those requests, and you pay OpenRouter directly.</p>

      <h3>The website</h3>
      <p>BrewTheory and its website are hosted on GitHub Pages. They set no cookies and have no analytics. GitHub may keep standard server logs, such as IP addresses, for security.</p>

      <h3>Deleting your data</h3>
      <p>Settings → <strong>Delete everything</strong> removes all your data from this device. Settings → Google Drive → <strong>Delete Drive backup</strong> removes the backup. Uninstalling the app also removes its data from the device. You can export everything to a file first in Settings.</p>

      <h3>Children</h3>
      <p>BrewTheory is meant for adults.</p>

      <h3>Changes and contact</h3>
      <p>If this policy changes, this page and its date will be updated. Questions: <Contact />.</p>
    </Prose>
  </Page>
);

export const About = () => {
  const feedback = supportMail('BrewTheory feedback', `\n\n—\nBrewTheory ${__APP_VERSION__}`);
  return (
    <Page title="About BrewTheory" back>
      <Logo style={{ width: 260, display: 'block', margin: '12px auto 4px' }} />
      <Prose>
        <p><strong>BrewTheory</strong> is a private coffee log: brews, beans, café cups, how they tasted, and what to change next time. Version {__APP_VERSION__}.</p>
        <ul className="link-list">
          <li><Link to="/privacy">Privacy policy</Link></li>
          <li><Link to="/help/ai">Setting up bArIsta’s AI</Link></li>
          {feedback && <li><a href={feedback}>Send feedback</a></li>}
        </ul>
      </Prose>

      <Section title="Credits">
        <Prose>
          <p>Flavour families are based on the <a href="https://www.sca.coffee/research/coffee-tasters-flavor-wheel" target="_blank" rel="noreferrer">Coffee Taster’s Flavor Wheel</a> by the Specialty Coffee Association and World Coffee Research, licensed under <a href="https://creativecommons.org/licenses/by-nc-nd/4.0/" target="_blank" rel="noreferrer">CC BY-NC-ND 4.0</a>.</p>
          <p>Country outlines from <a href="https://www.naturalearthdata.com" target="_blank" rel="noreferrer">Natural Earth</a> (public domain).</p>
          <p>bArIsta’s AI uses Google’s Gemma 4 model through OpenRouter.</p>
        </Prose>
      </Section>
    </Page>
  );
};

export const AiHelp = () => (
  <Page title="Setting up bArIsta’s AI" back>
    <Prose>
      <p>BrewTheory works fully without AI. With it, bArIsta can:</p>
      <ul>
        <li><strong>Scan a bag:</strong> fill in a new bean from a photo of the label, and the roaster’s own page.</li>
        <li><strong>Suggest a starting recipe</strong> for a bean, using your kit and past brews.</li>
        <li><strong>Help you dial in:</strong> what to change after a brew, and why. It’s on the brew’s page, once you’ve rated it.</li>
        <li><strong>Suggest what to do with a bean:</strong> the best way to brew it, a drink to make, or something new. It’s on the bean’s page.</li>
      </ul>

      <h3>What it costs</h3>
      <p>You pay OpenRouter directly, a little at a time. In our testing a bag scan cost about a penny or less, and a recipe or dial-in answer a fraction of a penny. Settings shows what you’ve spent this month.</p>

      <h3>Getting a key</h3>
      <ol>
        <li>Make an account at <a href="https://openrouter.ai" target="_blank" rel="noreferrer">openrouter.ai</a>.</li>
        <li>Add a small amount of credit.</li>
        <li>Create an API key, and give it a <strong>credit limit</strong> (a dollar or two is plenty) so it can never cost more.</li>
        <li>Copy the key (it starts with <code>sk-or-</code>) and paste it into <Link to="/settings">Settings → bArIsta → AI key</Link>, then tap <strong>Save and check</strong>.</li>
      </ol>

      <h3>Your data</h3>
      <p>The key stays on this phone. When you use an AI feature, the coffee details it needs (and the bag photo, for a scan) go to OpenRouter and the AI provider it picks; BrewTheory asks for providers that don’t keep data. See the <Link to="/privacy">privacy policy</Link>.</p>
    </Prose>
  </Page>
);
