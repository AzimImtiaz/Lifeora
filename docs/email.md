# Emails from LIFEORA

Supabase's own email service [sends only to members of the project's team, at most two an hour](https://supabase.com/docs/guides/auth/auth-smtp). With an email account of its own, LIFEORA can send confirmation and password links to everyone. Nothing in the app has to change.

**Status on 28 December 2026:** set up with a Gmail account made for LIFEORA. Creating an account and resetting a password with a code from a real email both worked on a phone with version 1.0.7.

## Which service

| Choice | Good | Less good |
|---|---|---|
| **A new Gmail account only for LIFEORA** | Free, no domain needed | Everyone who signs up sees its address. A limited number per day, and Google may block an account that sends a lot |
| A service such as Resend or Brevo with your own domain | Reliable, an address like `hello@yourdomain` | The domain costs money each year |

Do not use Gmail as the sender inside Brevo: [Brevo cannot authenticate it and replaces the address](https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-issues-with-domain-authentication-Brevo-code-DKIM-DMARC). Do not use your personal address either, because strangers would see it.

## Setting up Gmail

Never write the password in a chat, a file of this project or GitHub. It goes only into Supabase.

1. Create a new Google account for LIFEORA. Its address will be visible as the sender.
2. In that account, turn on **2-Step Verification** under Security.
3. Open [App passwords](https://myaccount.google.com/apppasswords), create one named `LIFEORA`, and keep the window open. It shows 16 letters once.
4. In the Supabase dashboard, open the project, then **Authentication**, **Emails**, **SMTP Settings**, and turn on **custom SMTP**:

   | Field | Value |
   |---|---|
   | Sender email | the new Gmail address |
   | Sender name | `LIFEORA` |
   | Host | `smtp.gmail.com` |
   | Port | `465` |
   | Username | the new Gmail address |
   | Password | the 16 letters, without spaces |

5. Save. Supabase then allows [30 emails an hour](https://supabase.com/docs/guides/auth/rate-limits); that is enough to start with.

6. Put the addresses of the app on the live project, in the main folder of this project: `npx supabase config push`. It shows what changes and asks first.

The texts of the emails are in `supabase/templates/`. `npx supabase config push` applies them.

## Trying it

1. On a phone with LIFEORA, sign out and create an account with an address that is **not** in the Supabase team.
2. The email should arrive within a few minutes. Look in Spam as well.
3. Enter the code from the email in LIFEORA. The email may be open on any device.
4. Try **Forgot password** in the same way.

If no email arrives, open **Logs, Auth** in the dashboard. `535 Username and Password not accepted` means that Gmail refused the sign-in: the username has to be the full address, and the password an app password made in that same account.

## What changes with it

Anybody with the app can then create an account. Everyone sees only their own entries. AI stays limited to the accounts you chose. There is no protection against automated sign-ups yet, so look at the list of users now and then.
