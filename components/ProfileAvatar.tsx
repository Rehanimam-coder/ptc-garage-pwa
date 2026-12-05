"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Props = { path?: string | null; name?: string | null; size?: number; className?: string };

export default function ProfileAvatar({ path, name, size = 36, className = "" }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!path || !supabase) { setUrl(null); return; }
    void supabase.storage.from("avatars").createSignedUrl(path, 3600).then(({ data, error }) => {
      if (active) setUrl(error ? null : data?.signedUrl || null);
    });
    return () => { active = false; };
  }, [path]);
  const initial = (name || "U").trim().slice(0, 1).toUpperCase();
  return url
    ? <img className={className} src={url} alt={name ? name + " profile photo" : "Profile photo"} style={{ width: size, height: size, minWidth: size, borderRadius: "50%", objectFit: "cover", display: "block", border: "1px solid #dce8e1" }} />
    : <div className={className} aria-label={name ? name + " profile initials" : "Profile initials"} style={{ width: size, height: size, minWidth: size, borderRadius: "50%", display: "grid", placeItems: "center", background: "#e4f4eb", color: "#08613b", fontWeight: 800, fontSize: Math.max(12, Math.round(size * .42)) }}>{initial}</div>;
}
