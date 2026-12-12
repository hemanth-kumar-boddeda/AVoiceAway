"use client";

// Shown when a screen crashes. Plain words in three languages; nothing here sends anything or dials: 112 is a link the person taps.
export function Recovery({ reset, plain }: { reset: () => void; plain?: boolean }) {
  const p = (s: string) => <p dir="auto" style={{ margin: "0 0 .75rem" }}>{s}</p>;
  return (
    <div role="alert" aria-live="assertive" style={{ maxWidth: "36rem", margin: "0 auto", padding: "1.5rem", fontSize: "1.25rem", lineHeight: 1.5 }}>
      <h1 style={{ fontSize: "1.6rem", margin: "0 0 .75rem" }}>Something went wrong on this screen</h1>
      {p("Your conversation is safe. Nothing was sent to your family.")}
      <p lang="te" dir="auto" style={{ margin: "0 0 .75rem" }}>ఈ స్క్రీన్‌లో సమస్య వచ్చింది. ఎవరికీ ఏమీ పంపలేదు. అత్యవసరమైతే మీరే 112 కి ఫోన్ చేయండి.</p>
      <p lang="hi" dir="auto" style={{ margin: "0 0 1rem" }}>इस स्क्रीन में समस्या आई। परिवार को कुछ नहीं भेजा गया। आपात स्थिति में खुद 112 पर फ़ोन करें।</p>
      <div style={{ display: "grid", gap: ".75rem" }}>
        <button type="button" className={plain ? undefined : "btn-primary"} onClick={reset} style={{ minHeight: "3.5rem", fontSize: "1.2rem" }}>Try again</button>
        <button type="button" className={plain ? undefined : "btn-secondary"} onClick={() => window.location.reload()} style={{ minHeight: "3.5rem", fontSize: "1.2rem" }}>Reload the page</button>
        <a href="tel:112" style={{ minHeight: "3.5rem", display: "grid", placeItems: "center", fontSize: "1.2rem", fontWeight: 700, border: "2px solid currentColor", borderRadius: ".5rem" }}>In an emergency, call 112 yourself</a>
      </div>
    </div>
  );
}
