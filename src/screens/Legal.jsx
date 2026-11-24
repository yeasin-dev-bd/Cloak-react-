import { useGoBack } from '../components/hooks';
import { Screen, ScreenHeader } from '../components/ui';

function LegalPage({ title, sections }) {
  const goBack = useGoBack('/');
  return (
    <Screen className="legal">
      <ScreenHeader title={title} onBack={goBack} />
      <article className="legal__body">
        {sections.map((s, i) => (
          <section key={s.title}>
            <h2>{i + 1}. {s.title}</h2>
            {s.body.map((p, j) => <p key={j}>{p}</p>)}
          </section>
        ))}
      </article>
    </Screen>
  );
}

export function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      sections={[
        { title: 'Introduction', body: ['Cloak is a privacy-focused chat application. It needs no sign-up and keeps nothing about you beyond what you type into a room.'] },
        { title: 'What We Collect', body: [
          "No accounts, no emails, no phone numbers — just a name you choose and a random session token kept only on your own device.",
          'Messages and the member list exist only while a room is open.'
        ] },
        { title: 'Data Usage & Retention', body: [
          "Everything — messages, member list, and the room record itself — lives only as long as the room does. When the room's creator closes it (or its timer runs out), all of that is permanently deleted from the database. Not archived. Not hidden. Actually gone."
        ] },
        { title: 'Tracking', body: ['Cloak does not use tracking cookies, analytics scripts, or advertising of any kind.'] }
      ]}
    />
  );
}

export function Terms() {
  return (
    <LegalPage
      title="Terms of Service"
      sections={[
        { title: 'Acceptance', body: ['By using Cloak, you agree to these terms. Cloak is provided for casual, private conversations between people who trust each other with a room code.'] },
        { title: 'Acceptable Use', body: ["Don't use Cloak for anything illegal or intended to harm others. Room creators can remove people from a room."] },
        { title: 'Temporary by Design', body: ["Rooms and their contents are temporary. They can be lost due to a network issue, a member closing the room, a session timer running out, or ordinary technical problems. Don't rely on Cloak for anything you need to keep permanently."] },
        { title: 'Limitations', body: ['Cloak is provided "as is", without warranty of any kind. Use it at your own discretion.'] }
      ]}
    />
  );
}
