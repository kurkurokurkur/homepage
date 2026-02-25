import type { Product } from "@/lib/products";

// search_products로 마지막에 검색된 상품 목록(전역 상태)
export let lastSearchResults: Product[] = [];

// 전역 lastSearchResults를 업데이트하는 함수
export const setLastSearchResults = (results: Product[]) => {
  lastSearchResults = results;
};

