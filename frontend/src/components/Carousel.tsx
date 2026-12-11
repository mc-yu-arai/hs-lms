"use client";

import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

// 横1段のカルーセル。追加ライブラリは使わず、CSSの横スクロールとスナップで実現する。
// - 操作: 左右の矢印ボタン(sm以上の幅のみ。スマートフォンではカードに重なるため出さない) /
//         タッチ(スワイプ) / トラックパッド・マウスの横スクロール
// - 子要素(カード)の幅は呼び出し側で指定する。shrink-0 snap-start と basis-[...] を付けること
//   (CAROUSEL_ITEM_CLASS を使うと、PC=3枚 / タブレット=2枚 / スマートフォン=1枚弱 になる)
// - 全部が1画面に収まるときは、矢印を出さない。端まで来たら、その方向の矢印は押せなくなる
// - resetKey が変わったとき(絞り込み条件の変更など)は、先頭に戻す
export const CAROUSEL_ITEM_CLASS =
  "shrink-0 snap-start basis-[85%] sm:basis-[calc((100%_-_1rem)/2)] lg:basis-[calc((100%_-_2rem)/3)]";

const GAP_PX = 16; // gap-4

interface CarouselProps {
  label: string;
  resetKey?: string;
  children: ReactNode;
}

export function Carousel({ label, resetKey, children }: CarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const itemCount = Children.count(children);

  const updateArrows = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    setCanPrev(track.scrollLeft > 1);
    setCanNext(track.scrollLeft < maxScroll - 1);
  }, []);

  // 幅の変化(画面サイズ・カードの増減)を監視して、矢印の状態を更新する
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(updateArrows);
    observer.observe(track);
    Array.from(track.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [updateArrows, itemCount]);

  useEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollLeft = 0;
  }, [resetKey]);

  function scrollByCard(direction: 1 | -1) {
    const track = trackRef.current;
    if (!track) return;
    const firstCard = track.firstElementChild as HTMLElement | null;
    const step = (firstCard?.offsetWidth ?? track.clientWidth) + GAP_PX;
    track.scrollBy({ left: direction * step, behavior: "smooth" });
  }

  const showArrows = canPrev || canNext;
  const arrowClass =
    "absolute top-1/2 z-10 hidden h-11 w-11 sm:flex -translate-y-1/2 items-center justify-center rounded-full border-2 border-gray-700 bg-white text-gray-900 shadow-md transition-colors hover:bg-gray-200 disabled:cursor-default disabled:border-gray-400 disabled:text-gray-400 disabled:shadow-none disabled:hover:bg-white";
  const chevron = (d: string) => (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );

  return (
    <div className="relative" role="region" aria-roledescription="カルーセル" aria-label={label}>
      <div
        ref={trackRef}
        onScroll={updateArrows}
        className="-my-2 flex snap-x snap-mandatory gap-4 overflow-x-auto py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {showArrows && (
        <>
          <button
            type="button"
            aria-label="前のコースへ"
            onClick={() => scrollByCard(-1)}
            disabled={!canPrev}
            className={`${arrowClass} left-1 sm:-left-4`}
          >
            {chevron("M15 5l-7 7 7 7")}
          </button>
          <button
            type="button"
            aria-label="次のコースへ"
            onClick={() => scrollByCard(1)}
            disabled={!canNext}
            className={`${arrowClass} right-1 sm:-right-4`}
          >
            {chevron("M9 5l7 7-7 7")}
          </button>
        </>
      )}
    </div>
  );
}
