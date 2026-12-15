"use client";

import { useRef, type VideoHTMLAttributes } from "react";
import { useCercaDePantalla } from "@/components/inbox/use-cerca-de-pantalla";

/** <video> que no baja nada hasta estar cerca de la pantalla. */
export function VideoDelChat(props: VideoHTMLAttributes<HTMLVideoElement>) {
  const ref = useRef<HTMLVideoElement>(null);
  const cerca = useCercaDePantalla(ref);
  return <video {...props} ref={ref} preload={cerca ? "metadata" : "none"} />;
}
