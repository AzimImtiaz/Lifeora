import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { SERVICES } from '../ai/services'
import { Card, PageHeader } from '../components/ui'

/** Set when the app is built. Without it the page names the project on GitHub. */
const CONTACT = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim()

const Contact = () => (CONTACT ? <a href={`mailto:${CONTACT}`}>{CONTACT}</a> : <a href="https://github.com/AzimImtiaz/Lifeora/issues">the LIFEORA project on GitHub</a>)
const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card title={title}>
    <div className="prose">{children}</div>
  </Card>
)

export function Privacy() {
  return (
    <>
      <PageHeader title="Privacy policy" summary="In effect from 31 December 2026." />
      <div className="settings">
        <Part title="In short">
          <p>LIFEORA keeps what you write so that you can use it on your devices. It shows no ads, contains no analytics or tracking, and LIFEORA does not sell your data or use it for anything else.</p>
        </Part>
        <Part title="What is stored">
          <ul>
            <li>Your email address, a protected form of your password, and your name and profile photo if you add them.</li>
            <li>What you enter: study, tasks, projects, money, debts, tuition, food, water, workouts, body measurements, your own trackers, and prayers, tasbih, Quran reading and fasts if you use the Islamic section.</li>
            <li>Photos and files you add. LIFEORA removes details such as the location from photos before they are uploaded; other files are stored as they are.</li>
            <li>Your settings and saved looks.</li>
            <li>If your account has AI: how many requests you made, when, how long they were and whether they worked. LIFEORA does not store your questions or the answers.</li>
            <li>Technical records of the sign-in service, such as times, internet addresses and the type of device, which keep accounts safe.</li>
          </ul>
          <p>LIFEORA does not ask for your location, contacts, camera, microphone or phone data. Body, food and fitness entries are health information. You decide whether to enter them.</p>
          <p>If you write about other people, such as students or people you owe money to, enter only what you need and are allowed to keep.</p>
        </Part>
        <Part title="Where it is stored and who can see it">
          <p>Accounts, entries and files are stored with Supabase, the company that runs LIFEORA’s database, and travel over encrypted connections. Rules in the database let each account reach only its own data. The people who run LIFEORA can technically access the database, and do so only to keep it working, to help you when you ask, or when the law requires it.</p>
          <p>Emails with codes for confirming an address or resetting a password are sent through Gmail, so Google handles your email address and the text of those emails.</p>
          <p>Your device keeps your sign-in and some settings. So that LIFEORA opens quickly, it also keeps your open tasks, study plans of the day and names of trackers for up to seven days. Signing out removes the sign-in and these lists from it.</p>
          <p>The Android app also keeps a copy of all your entries, and of your newest pictures and files up to 200 MB, so that every page works without a connection. The copy is encrypted with a key that the phone lets LIFEORA use but not read out. It protects against other apps, not against somebody who can open LIFEORA on your unlocked phone; the app lock is for that. Signing out removes the copy. Changes that have not reached your account stay on the phone, encrypted, until you sign in again. You can turn the copy off under Settings, Without a connection.</p>
          <p>Without that copy, entries you add without a connection are kept on your device, without encryption, until they reach your account. They stay there after signing out, so that they are not lost, and are sent only when you sign in again. You can remove them under Without a connection.</p>
          <p>App lock uses the fingerprint check of your phone. The phone tells LIFEORA only whether it matched; LIFEORA never sees or stores your fingerprint. The daily reminder is planned on your phone, shows numbers only and is not sent over the internet.</p>
          <p>Once a day, when you open it, the Android app asks GitHub for the number of the newest version. Nothing you entered goes along, but GitHub sees your internet address, as with every page you visit. You can turn this off under Settings, App updates.</p>
        </Part>
        <Part title="AI">
          <p>AI works for accounts chosen for a test, and for everyone who enters a key of their own from an AI company. Nothing goes to an AI service unless you write a message to the AI Assistant and send it. Your name and email address are not added to it. Your open tasks and study plans go along only with a message for which you tick that, and you can read them before you send it. This is offered only with services that do not train on them.</p>
          <p>The message, with the earlier part of the same chat, goes through LIFEORA’s server to the AI service you chose on the page, which writes the answer. These services exist:</p>
          <ul>
            {Object.values(SERVICES).map(({ name, company, note }) => (
              <li key={name}>
                {name} from {company}. {note}
              </li>
            ))}
          </ul>
          <p>Your own key is kept encrypted on your device only. With each message it passes through LIFEORA’s server to its company, and the server neither saves nor logs it. When you save a key, one short test question without anything about you goes to that company. Requests with your own key belong to your account there, under the terms you accepted with that company. Removing the key, deleting all data or deleting your account in the app removes it from the device.</p>
          <p>So do not write anything personal, confidential or about other people there. You must be at least 18 to use it.</p>
          <p>Counts of your requests are deleted with your account. Counts older than 90 days are deleted when you use AI again.</p>
        </Part>
        <Part title="Backups">
          <p>A backup is encrypted on your device with a password that LIFEORA never receives. It goes only where you save it. On the website you can choose Google Drive: LIFEORA then can see only the files it created there, and you can disconnect it at any time.</p>
          <p>For automatic backups, your phone keeps a key made from the password you chose. LIFEORA can use this key but not read it, and never sends it anywhere.</p>
          <p>The readable export is not encrypted. Keep it somewhere safe.</p>
        </Part>
        <Part title="Your choices">
          <ul>
            <li>See and change your entries in the app at any time.</li>
            <li>Take a copy with you under Settings, Backup and restore.</li>
            <li>
              <Link to="/settings/delete-data">Delete all your data</Link> and keep the account, or <Link to="/delete-account">delete your account</Link> with everything in it.
            </li>
            <li>Turn AI off under Settings, AI Assistant.</li>
          </ul>
          <p>Data is kept until you delete it. Safety copies made by the hosting company can hold deleted data for a limited time before they are replaced.</p>
        </Part>
        <Part title="Children">
          <p>LIFEORA is not meant for children under 13. If a child has made an account, write to us and it will be deleted.</p>
        </Part>
        <Part title="Questions and changes">
          <p>
            Write to <Contact />.{!CONTACT && ' Everyone can read what is written there, so leave out personal details.'} If this policy changes, the new version and its date appear on this page.
          </p>
        </Part>
      </div>
    </>
  )
}

/** Also for people who no longer have the app, so it can be read without signing in. */
export function DeleteAccountHelp() {
  return (
    <>
      <PageHeader title="Delete your LIFEORA account" summary="You can do this yourself at any time." />
      <div className="settings">
        <Part title="In the app or on the website">
          <ol>
            <li>
              <Link to="/account">Open Account</Link> and sign in if asked.
            </li>
            <li>Choose Delete my account.</li>
            <li>Enter your password, type DELETE, and confirm.</li>
          </ol>
        </Part>
        <Part title="What is deleted">
          <p>Your account, name and email address, all entries of every module, your settings, and all photos and files. This happens at once and cannot be undone.</p>
          <p>Backups you saved on your devices or in Google Drive stay there until you delete them. Safety copies made by the hosting company can hold deleted data for a limited time before they are replaced.</p>
        </Part>
        <Part title="If you cannot sign in">
          <p>
            <Link to="/forgot-password">Reset your password</Link> first. If that does not work, write to <Contact />{CONTACT ? ' from the email address of the account.' : '. Everyone can read what is written there, so leave out your email address and other personal details.'}
          </p>
        </Part>
        <Part title="Deleting only some data">
          <p>
            Every entry, photo and file can be deleted on its own in the app. <Link to="/settings/delete-data">Delete all data</Link> removes them all at once and keeps the account.
          </p>
        </Part>
      </div>
    </>
  )
}
