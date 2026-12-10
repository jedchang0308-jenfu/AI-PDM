"use client";

import { useState, type ReactNode } from "react";
import { LoadingIndicator } from "./loading-indicator";
import styles from "./assembly-model-preview.module.css";

export function AssemblyModelPreview({ href, name, large=false, fallback }: {
  href:string;name:string;large?:boolean;fallback?:ReactNode;
}) {
  const [loaded,setLoaded]=useState("");
  const [failed,setFailed]=useState("");
  const ready=loaded===href && failed!==href;
  const loading=!ready && failed!==href;
  return <span className={large?styles.large:styles.small} data-ready={ready} aria-label={`${name} 的 3D 預覽`}>
    {!ready && fallback && <span className={styles.fallback}>{fallback}</span>}
    {/* The protected PNG endpoint authorizes this exact package/revision on every read.
        Native lazy images also avoid mounting a document preview state machine per node. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img key={href} src={href} alt={large?`${name} 的 3D 預覽`:""} loading={large?"eager":"lazy"}
      data-preview-media="image" onLoad={()=>{setLoaded(href);setFailed("");}} onError={()=>setFailed(href)}/>
    {loading && <span className={styles.loading}><LoadingIndicator>讀取預覽中</LoadingIndicator></span>}
    {large && failed===href && <span className={styles.unavailable}>預覽暫時無法顯示</span>}
  </span>;
}
