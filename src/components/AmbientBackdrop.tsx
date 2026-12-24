export function AmbientBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        className="absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full opacity-30 blur-[120px]"
        style={{ background: "radial-gradient(circle, #FF6B2C 0%, transparent 70%)" }}
      />
      <div
        className="absolute -right-40 top-1/4 h-[560px] w-[560px] rounded-full opacity-25 blur-[130px]"
        style={{ background: "radial-gradient(circle, #FF3D81 0%, transparent 70%)" }}
      />
      <div
        className="absolute bottom-[-180px] left-1/3 h-[460px] w-[460px] rounded-full opacity-15 blur-[130px]"
        style={{ background: "radial-gradient(circle, #2EE6A6 0%, transparent 70%)" }}
      />
    </div>
  );
}
