"use client";

import { useState } from "react";
import { isJacketSeen, markJacketSeen } from "@/lib/jacket-seen";

/**
 * 재킷 이미지 한 장(D82, 모션 PR 6). 불러오기 전에는 투명이라 아래 단색 칸(bg-jacket)이 보이고, 불러오면(onLoad) 서서히 나타난다.
 * 이미 본 주소는 처음부터 보이는 상태로 그려서(jacket-seen) 목록을 다시 그리거나 스크롤해도 다시 나타나지 않는다. 불러오기에 실패하면 계속 투명이라 깨진 이미지 대신 단색 칸이 남는다.
 * 캐시에서 바로 오는 이미지는 hydrate 전에 load가 끝나 onLoad를 놓칠 수 있어, ref에서 complete를 한 번 확인한다. 크기는 부모 칸이 정하므로(absolute inset-0) 배치가 바뀌지 않는다.
 */
function JacketImg({ url, title }: { url: string; title: string }) {
  const [loaded, setLoaded] = useState(() => isJacketSeen(url));
  const done = () => {
    markJacketSeen(url);
    setLoaded(true);
  };
  return (
    // 우리 사이트의 작은 고정 크기 이미지라 next/image의 최적화가 필요 없다(외부 주소를 불러오지 않는다)
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={(el) => {
        if (el && !loaded && el.complete && el.naturalWidth > 0) done();
      }}
      src={url}
      alt={title}
      loading="lazy"
      decoding="async"
      data-loaded={loaded ? "true" : "false"}
      onLoad={done}
      className="motion-jacket absolute inset-0 h-full w-full object-cover"
    />
  );
}

/**
 * 재킷 칸 (D54, DESIGN-UI 8장). 주소가 있으면 우리 사이트의 재킷 이미지(`/jackets/…webp`), 없으면 같은 크기의 단색 칸이다.
 * 칸을 그릴지(운영 설정 + 개인 `재킷 표시`)는 부르는 쪽이 useJackets().visible로 정한다.
 * 이미지는 장식이 아니라 곡의 그림이라 alt에 곡명을 넣는다(곡명 글자가 옆에 있어 읽기 프로그램에는 alt를 비워도 되지만, 이미지만 보이는 칸을 대비).
 * 크기는 className으로 고정해 레이아웃이 흔들리지 않게 하고, 화면 밖은 늦게 불러온다(lazy).
 *
 * `badge`(2026-11-08, 레이팅 줄의 속성 칩): 재킷 모서리에 걸쳐 밖으로 튀어나오는 작은 표지를 얹는 자리.
 * 칩이 재킷 밖으로 나와야 하므로 이때는 바깥 상자를 overflow visible로 두고, 둥글게 자르는 overflow-hidden은
 * 이미지·단색 칸을 담는 안쪽 상자에만 건다(rounded-[inherit]로 바깥과 같은 모서리). 바깥 상자는 aria-hidden이 아니라서
 * 칩의 글자는 읽기 프로그램에 그대로 읽힌다. badge가 없으면 예전 구조 그대로다.
 */
export function SongJacket({
  url = null,
  title = "",
  className = "",
  children,
  badge,
  collapse,
}: {
  url?: string | null;
  title?: string;
  className?: string;
  children?: React.ReactNode;
  /** 재킷 왼쪽 위 모서리에 걸쳐 놓을 표지(속성 칩 등). 있으면 바깥 상자가 overflow visible이 된다. */
  badge?: React.ReactNode;
  /** 곡 상세 머리에서 스크롤에 따라 움직일 때의 이름(`data-collapse`, use-collapsing-header) */
  collapse?: string;
}) {
  if (badge) {
    return (
      <div data-collapse={collapse} className={`relative shrink-0 ${className}`}>
        <div aria-hidden={url ? undefined : true} className="absolute inset-0 overflow-hidden rounded-[inherit] bg-jacket">
          {url ? <JacketImg url={url} title={title} /> : null}
          {children}
        </div>
        {badge}
      </div>
    );
  }
  return (
    <div data-collapse={collapse} aria-hidden={url ? undefined : true} className={`relative shrink-0 overflow-hidden bg-jacket ${className}`}>
      {url ? <JacketImg url={url} title={title} /> : null}
      {children}
    </div>
  );
}
