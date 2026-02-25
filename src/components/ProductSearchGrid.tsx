import { useEffect, useState } from "react";
import { saerch_products, Product } from "@/lib/products";

interface ProductSearchGridProps {
  /** 검색어 (예: "데스크 매트") */
  query: string;
}

export const ProductSearchGrid = ({ query }: ProductSearchGridProps) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchProducts = async () => {
      if (!query.trim()) {
        setProducts([]);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const results = await saerch_products(query);
        setProducts(results);
      } catch (err) {
        console.error("상품 검색 중 오류:", err);
        setError("상품을 불러오는 중 오류가 발생했습니다.");
      } finally {
        setLoading(false);
      }
    };

    fetchProducts();
  }, [query]);

  if (!query.trim()) {
    return (
      <p className="text-sm text-muted-foreground">
        검색어를 입력하면 관련 상품을 카드 형태로 보여드립니다.
      </p>
    );
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">상품을 불러오는 중입니다...</p>;
  }

  if (error) {
    return <p className="text-sm text-red-500">{error}</p>;
  }

  if (products.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        "{query}"에 대한 검색 결과가 없습니다.
      </p>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((product, index) => (
        <div
          key={product.id}
          className="flex flex-col rounded-lg border bg-card p-4 shadow-sm transition hover:shadow-md"
        >
          {/* 번호 */}
          <div className="mb-2 text-xs font-medium text-muted-foreground">
            #{index + 1}
          </div>

          {/* 이미지 */}
          {product.image && (
            <div className="mb-3 aspect-video w-full overflow-hidden rounded-md bg-muted">
              <img
                src={product.image}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          {/* 이름 */}
          <h3 className="mb-1 line-clamp-2 text-sm font-semibold">{product.name}</h3>

          {/* 가격 */}
          <p className="mb-1 text-sm font-medium text-primary">
            {product.price.toLocaleString("ko-KR")}
            <span className="ml-1 text-xs text-muted-foreground">원</span>
          </p>

          {/* 재고 수량 */}
          <p className="mt-auto text-xs text-muted-foreground">
            재고 수량:{" "}
            {typeof product.stock === "number"
              ? `${product.stock.toLocaleString("ko-KR")}개`
              : "정보 없음"}
          </p>
        </div>
      ))}
    </div>
  );
};

