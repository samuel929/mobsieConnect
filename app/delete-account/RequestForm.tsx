"use client";

import { useState, type FormEvent } from "react";

export default function RequestForm() {
  const [step, setStep] = useState<"email" | "verify" | "done">("email");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const verify = step === "verify";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const code = new FormData(event.currentTarget).get("code");
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/delete-account/", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(verify ? {email, code} : {email}),
      });
      if (!response.headers.get("content-type")?.includes("application/json")) {
        setError("Online account deletion is currently unavailable. Use the email request option below.");
        return;
      }
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setError(result.error?.code === "INVALID_CODE" ? "Invalid or expired code. Check your email or request another code." : "Unable to continue. Try again later or contact support.");
        return;
      }
      setStep(result.data.verified ? "done" : "verify");
    } catch {
      setError("Could not confirm the result. Check your connection or contact support.");
    } finally { setBusy(false); }
  }

  if (step === "done") return <p role="status">Request verified and submitted for school review. Your account is not yet deleted. Look for a confirmation email after processing.</p>;
  const style = {display:"block", padding:12, border:"1px solid #78938f", borderRadius:10, width:"100%", fontSize:16, marginBottom:16};
  return <form onSubmit={submit} style={{background:"#eff8f5", padding:20, borderRadius:16}}>
    <label>Parent account email
      <input type="email" autoComplete="email" required maxLength={254} style={style}
        value={email} readOnly={verify || busy} onChange={e=>setEmail(e.target.value)} />
    </label>
    {verify && <>
      <p role="status">If this account is eligible, check your inbox and spam folder for a code. It expires in 15 minutes. Wait two minutes before requesting another.</p>
      <label>Verification code<input name="code" required autoComplete="one-time-code" pattern="[a-fA-F0-9]{16}" style={style} /></label>
      <label><input type="checkbox" required /> I request permanent deletion of my parent account and associated data.</label>
    </>}
    {error && <p role="alert">{error}</p>}
    <button disabled={busy} style={{display:"block",background:"#00766b",color:"white",border:0,borderRadius:24,padding:"12px 18px",marginTop:12}}>
      {busy ? "Please wait…" : verify ? "Submit deletion request" : "Send verification code"}
    </button>
    {verify && <button type="button" disabled={busy} onClick={()=>{setStep("email");setError("");}}>Change email or request another code</button>}
  </form>;
}
