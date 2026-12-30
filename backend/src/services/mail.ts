/** Mail over `SMTP_URL`. Without it nothing is sent. */
import nodemailer from "nodemailer";
import { config } from "../config.js";

export type MailKind = "verify" | "reset" | "exists" | "usernameTaken";
export type Language = "de" | "en";

const texts: Record<Language, Record<MailKind, [subject: string, body: string]>> = {
  en: {
    verify: ["Confirm your address", "Open this link to activate your account. It works once, within 24 hours:\n\n{link}"],
    reset: ["Set a new password", "Open this link to set a new password. It works once, within 24 hours:\n\n{link}"],
    exists: [
      "You already have an account",
      "Somebody, probably you, tried to register with this address. There is already an account for it.\nIf you forgot the password, use \"Forgot password\" here:\n\n{link}",
    ],
    usernameTaken: ["Please choose another username", "The username you chose is already taken. Register again here:\n\n{link}"],
  },
  de: {
    verify: ["Adresse bestätigen", "Öffne diesen Link, um dein Konto zu aktivieren. Er funktioniert einmal, 24 Stunden lang:\n\n{link}"],
    reset: ["Neues Passwort setzen", "Öffne diesen Link, um ein neues Passwort zu setzen. Er funktioniert einmal, 24 Stunden lang:\n\n{link}"],
    exists: [
      "Du hast bereits ein Konto",
      "Jemand, wahrscheinlich du, wollte sich mit dieser Adresse registrieren. Es gibt bereits ein Konto dafür.\nFalls du das Passwort vergessen hast, nutze hier „Passwort vergessen“:\n\n{link}",
    ],
    usernameTaken: ["Bitte wähle einen anderen Benutzernamen", "Der gewählte Benutzername ist bereits vergeben. Registriere dich hier erneut:\n\n{link}"],
  },
};

const transport = config.SMTP_URL ? nodemailer.createTransport(config.SMTP_URL) : null;

export const mailer = {
  enabled: !!transport,

  /** Never throws and need not be awaited: how long it takes must not tell anything. */
  async send(to: string, kind: MailKind, language: Language, link: string): Promise<void> {
    if (!transport) return;
    const [subject, body] = texts[language][kind];
    try {
      await transport.sendMail({
        from: config.MAIL_FROM,
        to,
        subject: `${config.INSTANCE_NAME}: ${subject}`,
        text: body.replace("{link}", link),
      });
    } catch (err) {
      // Without the recipient and the link.
      console.error("sending mail failed:", (err as { code?: string }).code ?? "unknown error");
    }
  },

  /** For the start: a wrong `SMTP_URL` should show at once. */
  async check(): Promise<boolean> {
    if (!transport) return true;
    return transport.verify().then(
      () => true,
      () => false,
    );
  },
};
