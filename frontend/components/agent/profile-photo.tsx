"use client";

import Image from "next/image";
import { useState, useSyncExternalStore, type ChangeEvent } from "react";

const photoTypes = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const photoSize = 128;
const maxBytes = 10 * 1024 * 1024;
const photoChanged = "astra:profile-photo-changed";

function subscribe(callback: () => void) {
  window.addEventListener(photoChanged, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(photoChanged, callback);
    window.removeEventListener("storage", callback);
  };
}

const photoKey = (userId: string) => `astra:avatar:v1:${userId}`;

function useProfilePhoto(userId: string) {
  return useSyncExternalStore(subscribe, () => readPhoto(photoKey(userId)), () => undefined);
}

export function ProfileAvatar({ userId, name, size = 24 }: { userId: string; name: string; size?: number }) {
  const photo = useProfilePhoto(userId);
  return photo
    ? <Image className="agent-profile-avatar" src={photo} alt="" width={size} height={size} unoptimized />
    : <span className="agent-profile-avatar" aria-hidden="true" data-initial={Array.from(name)[0]?.toUpperCase()} />;
}

function readPhoto(key: string) {
  try {
    const saved = localStorage.getItem(key);
    return saved && /^data:image\/(webp|png);base64,/.test(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

async function cropPhoto(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = url;
    try { await image.decode(); }
    catch { throw new Error("This photo could not be opened."); }

    const { naturalWidth: width, naturalHeight: height } = image;
    const side = Math.min(width, height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = photoSize;
    const context = canvas.getContext("2d");
    if (!context || !side) throw new Error("This photo could not be opened.");
    context.drawImage(image, (width - side) / 2, (height - side) / 2, side, side, 0, 0, photoSize, photoSize);
    return canvas.toDataURL("image/webp", 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function useProfilePhotoEditor(userId: string) {
  const photo = useProfilePhoto(userId);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || saving) return;
    setStatus("");
    if (!photoTypes.includes(file.type) || file.size > maxBytes) {
      setError("Choose a JPEG, PNG, WebP, or AVIF photo up to 10 MB.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const next = await cropPhoto(file);
      try { localStorage.setItem(photoKey(userId), next); }
      catch { throw new Error("The photo could not be saved in this browser."); }
      window.dispatchEvent(new Event(photoChanged));
      setStatus("Profile picture updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The photo could not be changed.");
    } finally {
      setSaving(false);
    }
  }

  function removePhoto() {
    setStatus("");
    setError("");
    try {
      localStorage.removeItem(photoKey(userId));
      window.dispatchEvent(new Event(photoChanged));
      setStatus("Profile picture removed.");
    } catch {
      setError("The photo could not be removed from this browser.");
    }
  }

  return { photo, status, error, saving, choosePhoto, removePhoto, accept: photoTypes.join(",") };
}
