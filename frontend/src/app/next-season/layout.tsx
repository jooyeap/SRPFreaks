import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/page-metadata";

/** 탭 제목만 정한다(다음 시즌 미리보기). 화면 본문은 page.tsx가 그린다. */
export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("NextSeason.title");
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
