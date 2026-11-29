/*
 * The Apex logo: a peak stroke in ink with a teal swoosh running under it.
 *
 * Both are Apex's own artwork. The mark is their apex-mark.svg verbatim; the APEX
 * lettering is the vector paths out of their apex-logo.svg. That file ships the mark a
 * second time as a 27 KB embedded PNG, which is skipped here — these two strokes are the
 * same drawing at any size, for 400 bytes and no raster to go soft on a retina sidebar.
 *
 * The peak is a prop rather than a fixed colour because #1E2328 disappears against the
 * ink sign-in panel; the teal swoosh is left alone, since it carries on white and on ink
 * equally well and it is the half people recognise.
 */

/** Just the mark, on a square canvas centred on the artwork (for favicons and tight spots). */
export function AP_LogoMark({ size = 32, peak = "#1E2328" }: { size?: number; peak?: string }) {
  return (
    <svg width={size} height={size} viewBox="2.5 -10.5 112 112" fill="none" aria-hidden="true">
      <path d="M17 56L53 13L80 49" stroke={peak} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M14 67C34 68 47 57 61 48C76 39 93 39 101 50C107 59 103 73 91 76C82 78 76 75 72 70"
        stroke="#00B3A4"
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The APEX wordmark, as vector letterforms. Takes its colour from the text around it. */
function AP_Wordmark({ height = 14 }: { height?: number }) {
  return (
    <svg height={height} viewBox="128 24 200 43" fill="currentColor" aria-hidden="true">
      <path d="M128 67L151 24H165L188 67H174L169 57H147L142 67H128ZM152 47H164L158 34L152 47Z" />
      <path d="M193 67V24H215C224 24 232 31 232 40C232 49 224 56 215 56H206V67H193ZM206 45H214C218 45 221 43 221 40C221 36 218 34 214 34H206V45Z" />
      <path d="M240 67V24H276V34H253V41H274V51H253V57H278V67H240Z" />
      <path d="M284 67L298 45L285 24H300L306 35L312 24H327L313 45L328 67H313L306 55L299 67H284Z" />
    </svg>
  );
}

export function AP_Logo({ inverted = false }: { inverted?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label="Apex Tasks">
      <AP_LogoMark peak={inverted ? "#FFFFFF" : "#1E2328"} />
      <span className={`inline-flex items-baseline gap-1.5 ${inverted ? "text-white" : "text-ink-700"}`}>
        <AP_Wordmark />
        <span className={`text-lg leading-none font-medium tracking-tight ${inverted ? "text-brand-200" : "text-brand-700"}`}>
          Tasks
        </span>
      </span>
    </span>
  );
}
