/** Factory home backdrop: app-background texture + dark gradient wash over #0A1D25. */
export function ScreenBackdrop() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center opacity-40 mix-blend-overlay"
        style={{ backgroundImage: "url('/assets/app-background.png')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-b from-[#0A1D25]/85 via-[#0D252F]/90 to-[#0A1D25]/[0.97]"
      />
    </>
  );
}
