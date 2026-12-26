export default function PaperScene() {
  return (
    <div
      className="scene"
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const el = e.currentTarget,
          box = el.getBoundingClientRect();
        el.style.setProperty(
          "--ry",
          ((e.clientX - box.left) / box.width - 0.5) * 22 + "deg",
        );
        el.style.setProperty(
          "--rx",
          (0.5 - (e.clientY - box.top) / box.height) * 18 + "deg",
        );
      }}
      onPointerLeave={(e) => {
        e.currentTarget.style.cssText = "";
      }}
    >
      <div className="sky" aria-hidden="true"></div>
      <div className="orbit" aria-hidden="true">
        {Array.from({ length: 19 }, (_, i) => (
          <i
            key={i}
            style={{
              left: 8 + ((i * 47) % 83) + "%",
              top: 10 + ((i * 61) % 80) + "%",
              animationDelay: -i * 0.48 + "s",
            }}
          />
        ))}
        <img src="/crane.svg" alt="" />
        <img src="/crane.svg" alt="" />
      </div>
      <div className="hovering">
        <img
          className="parcel"
          src="/fortune.webp"
          alt="A folded paper fortune tied with red and gold cord"
        />
      </div>
    </div>
  );
}
