"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

// 絞り込み中でも、結果を表示する領域の高さを「絞り込み前の高さ」に保つためのフック。
// 検索のたびに結果が減ってページが短くなると、ブラウザが表示位置を勝手に引き上げてしまうため、
// 領域の高さを固定して、ページの長さが変わらないようにする。
//
// 使い方: const [setResultsElement, resultsStyle] = useReservedHeight(isFiltered);
//         <div ref={setResultsElement} style={resultsStyle}> ...結果... </div>
// - 絞り込みをしていない間(isFiltered=false)は、領域の高さを測り続ける(画面幅の変化にも追従)
// - 絞り込み中は、最後に測った高さを最小の高さ(min-height)として適用する
export function useReservedHeight(isFiltered: boolean) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [reservedHeight, setReservedHeight] = useState<number | null>(null);
  const isFilteredRef = useRef(isFiltered);

  // 描画の直後(ブラウザがサイズ変化を通知するより前)に最新の値にそろえる
  useLayoutEffect(() => {
    isFilteredRef.current = isFiltered;
  }, [isFiltered]);

  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (!isFilteredRef.current) setReservedHeight(element.offsetHeight);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  const style = isFiltered && reservedHeight !== null ? { minHeight: reservedHeight } : undefined;
  return [setElement, style] as const;
}
