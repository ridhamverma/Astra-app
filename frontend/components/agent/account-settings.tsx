"use client";

import { useRef, useState, type FormEvent } from "react";
import { SignOutIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authApi, type AuthUser } from "@/services/auth";
import { setSendOnEnter, useSendOnEnter } from "./chat-preferences";
import { ProfileAvatar, useProfilePhotoEditor } from "./profile-photo";
import styles from "@/app/(site)/settings/settings.module.css";

export function AccountSettings() {
  const { user, setUser } = useAuth();
  return user && <SettingsForm key={user.id} user={user} onUserChange={setUser} />;
}

function SettingsForm({ user, onUserChange }: { user: AuthUser; onUserChange: (user: AuthUser) => void }) {
  const [draft, setDraft] = useState<string>();
  const [nameFeedback, setNameFeedback] = useState<{ text: string; error?: boolean }>();
  const [preferenceError, setPreferenceError] = useState("");
  const [sessionError, setSessionError] = useState("");
  const [pending, setPending] = useState<"profile" | "logout">();
  const sendOnEnter = useSendOnEnter(user.id);
  const photo = useProfilePhotoEditor(user.id);
  const photoPicker = useRef<HTMLInputElement>(null);
  const savedName = user.display_name ?? "";
  const name = draft ?? savedName;
  const nameChanged = !!name.trim() && name.trim() !== savedName;

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!nameChanged || pending) return;
    setPending("profile");
    setNameFeedback(undefined);
    try {
      onUserChange(await authApi.updateProfile(name.trim()));
      setDraft(undefined);
      setNameFeedback({ text: "Display name saved." });
    } catch (error) {
      setNameFeedback({ text: error instanceof Error ? error.message : "Could not save your display name.", error: true });
    } finally {
      setPending(undefined);
    }
  }

  function changeSendPreference(enabled: boolean) {
    try {
      setSendOnEnter(user.id, enabled);
      setPreferenceError("");
    } catch {
      setPreferenceError("Your browser could not save this preference.");
    }
  }

  async function signOut() {
    if (pending || photo.saving) return;
    setPending("logout");
    setSessionError("");
    try {
      await authApi.logout();
      window.location.replace("/");
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : "Could not sign out.");
      setPending(undefined);
    }
  }

  return (
    <div className={styles.sections}>
      <section className={styles.panel} aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        <div className={styles.photoRow}>
          <div className={styles.photo}><ProfileAvatar userId={user.id} name={savedName || user.email} size={56} /></div>
          <div className={styles.details}>
            <div className={styles.actions}>
              <Button type="button" variant="outline" className={styles.secondary}
                disabled={photo.saving || pending === "logout"} onClick={() => photoPicker.current?.click()}>
                <UploadSimpleIcon size={16} /> {photo.saving ? "Updating picture…" : "Change profile picture"}
              </Button>
              {photo.photo && <Button type="button" variant="ghost" className={styles.quiet}
                disabled={photo.saving || pending === "logout"} onClick={photo.removePhoto}>Remove</Button>}
            </div>
            <input type="file" ref={photoPicker} aria-label="Profile picture" accept={photo.accept} hidden onChange={photo.choosePhoto} />
            <p>JPEG, PNG, WebP, or AVIF up to 10 MB. Saved in this browser.</p>
            {photo.error && <p className={styles.error} role="alert">{photo.error}</p>}
            <div className={styles.feedback} role="status">{photo.status}</div>
          </div>
        </div>
        <form className={styles.nameForm} onSubmit={saveProfile} aria-busy={pending === "profile"}>
          <label className={styles.field} htmlFor="settings-name">
            Display name
            <Input id="settings-name" className={styles.input} value={name} maxLength={200} required autoComplete="name"
              disabled={!!pending} onChange={event => { setDraft(event.target.value); setNameFeedback(undefined); }} />
          </label>
          <Button type="submit" className={styles.primary} disabled={!nameChanged || !!pending}>
            {pending === "profile" ? "Saving…" : "Save name"}
          </Button>
          <div className={styles.feedback} role={nameFeedback?.error ? "alert" : "status"}
            data-error={nameFeedback?.error}>{nameFeedback?.text}</div>
        </form>
        <dl className={styles.email}><dt>Account email</dt><dd>{user.email}</dd></dl>
      </section>

      <section className={styles.panel} aria-labelledby="chat-heading">
        <h2 id="chat-heading">Chat</h2>
        <div className={styles.preference}>
          <div className={styles.details}>
            <label htmlFor="settings-send-on-enter">Enter to send</label>
            <p id="settings-send-help">When off, Enter adds a new line. Ctrl or ⌘ + Enter sends. Saved in this browser.</p>
          </div>
          <input id="settings-send-on-enter" className={styles.switch} type="checkbox" role="switch"
            aria-describedby="settings-send-help" checked={sendOnEnter}
            onChange={event => changeSendPreference(event.target.checked)} />
        </div>
        {preferenceError && <p className={styles.error} role="alert">{preferenceError}</p>}
      </section>

      <section className={`${styles.panel} ${styles.session}`} aria-labelledby="session-heading">
        <h2 id="session-heading">Session</h2>
        <Button type="button" variant="outline" className={styles.secondary} onClick={() => void signOut()} disabled={!!pending || photo.saving}>
          <SignOutIcon size={16} /> {pending === "logout" ? "Signing out…" : "Sign out"}
        </Button>
        {sessionError && <p className={styles.error} role="alert">{sessionError}</p>}
      </section>
    </div>
  );
}
