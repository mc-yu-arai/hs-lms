"use client";

interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  // 全件数と表示中の件数。キーワード入力中だけ「表示中/全件」を出す
  total?: number;
  shown?: number;
  // 件数の表示を強制する(キーワード以外の絞り込み条件と併用するとき用)。未指定なら、キーワード入力中だけ表示
  forceShowCount?: boolean;
  className?: string;
}

export function SearchBox({ value, onChange, placeholder, total, shown, forceShowCount, className = "" }: SearchBoxProps) {
  const showCount = (forceShowCount ?? value.trim().length > 0) && total !== undefined && shown !== undefined;
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full min-w-[16rem] max-w-xs rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
      />
      {showCount && (
        <span className="whitespace-nowrap text-xs text-gray-500" role="status">
          {shown}/{total}件
        </span>
      )}
    </div>
  );
}
