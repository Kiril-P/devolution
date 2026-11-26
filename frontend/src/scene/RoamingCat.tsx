import type { CSSProperties } from "react";
import * as art from "./assets";
import { CAT } from "./layout";
import type { CatPose } from "./life";

export function RoamingCat({ pose, onPet }: { pose: CatPose; onPet?: () => void }) {
  const src = art.asset(pose.mode === "walk" ? "founder/cat-walk.png" : "founder/cat-sit.png");
  const fallback = art.asset("founder/cat.png");
  const frames = pose.mode === "walk" ? 6 : 4;
  return (
    <span
      className="scene__roam"
      style={
        {
          transform: `translate(${pose.x}px, ${pose.y}px)`,
          transition: `transform ${pose.ms}ms steps(${pose.steps})`,
        } as CSSProperties
      }
    >
      <span
        role={onPet ? "button" : undefined}
        aria-label={onPet ? "Pet the cat" : undefined}
        tabIndex={onPet ? 0 : undefined}
        onClick={onPet}
        onKeyDown={onPet ? (e) => (e.key === "Enter" || e.key === " ") && onPet() : undefined}
        className={`strip anim anim--loop scene__roamcat${onPet ? " scene__roamcat--pet" : ""}${pose.left ? " scene__roamcat--left" : ""}`}
        style={
          {
            width: CAT.w,
            height: CAT.h,
            backgroundImage: `url(${src ?? fallback})`,
            "--w": `${CAT.w}px`,
            "--n": src ? frames : 1,
            "--dur": `${pose.mode === "walk" ? frames * 110 : frames * 700}ms`,
          } as CSSProperties
        }
      />
    </span>
  );
}
