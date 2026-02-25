import { supabase } from "@/lib/supabase";
import { currentUserEmail } from "@/lib/currentUser";
import { requestPayment } from "@/lib/tossPayments";
import { PaymentItem } from "@/lib/payments";

interface CreateOrderParams {
  product_id: number;
  quantity: number;
  customer_email?: string | null;
  customer_name?: string | null;
}

interface CreateOrderResult {
  ok: boolean;
  error?: string;
  message?: string;
  // 이후 주문 생성 단계에서 사용할 고객 정보
  customer: {
    id: number | null; // 기존 고객이면 PK, 없으면 null
    email: string;
    name: string;
  } | null;
  // 주문 요약 정보 (payments 테이블 저장용, 로컬 스토리지에 저장됨)
  order?: {
    customer_name: string;
    customer_email: string;
    product_id: number;
    product_name: string;
    product_image: string;
    quantity: number;
    total_price: number;
  };
}

/**
 * 주문 생성 전, 고객 이메일/이름을 확인하고 customers 테이블을 조회하는 함수
 * 결제 요청 후 주문 정보를 로컬 스토리지에 저장하여
 * 결제 성공 페이지(/payment/success)에서 payments 테이블에 저장합니다.
 */
export const create_order = async ({
  product_id,
  quantity,
  customer_email,
  customer_name,
}: CreateOrderParams): Promise<CreateOrderResult> => {
  // 1. 이메일 결정: 우선 순위 = 명시적으로 받은 customer_email > currentUserEmail
  const finalEmail = customer_email?.trim() || currentUserEmail?.trim() || "";

  if (!finalEmail) {
    return {
      ok: false,
      error: "이메일을 알려주세요.",
      customer: null,
    };
  }

  // 2. customers 테이블에서 이메일로 조회
  const { data: existingCustomers, error: customerError } = await supabase
    .from("customers")
    .select("*")
    .eq("email", finalEmail);

  if (customerError) {
    console.error("고객 조회 오류:", customerError);
    return {
      ok: false,
      error: "고객 정보를 조회하는 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.",
      customer: null,
    };
  }

  const existingCustomer = existingCustomers && existingCustomers.length > 0
    ? existingCustomers[0]
    : null;

  // 3. 이름 결정: 우선 순위 = 기존 고객 이름 > 명시적으로 받은 customer_name
  const finalName =
    (existingCustomer?.name as string | undefined)?.trim() ||
    customer_name?.trim() ||
    "";

  if (!finalName) {
    return {
      ok: false,
      error: "이름을 알려주세요.",
      customer: null,
    };
  }

  // 4. product_id로 상품 조회
  const { data: products, error: productError } = await supabase
    .from("products")
    .select("*")
    .eq("id", product_id)
    .limit(1);

  if (productError) {
    console.error("상품 조회 오류:", productError);
    return {
      ok: false,
      error: "상품 정보를 조회하는 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.",
      customer: null,
    };
  }

  const product = products && products.length > 0 ? products[0] : null;

  if (!product) {
    return {
      ok: false,
      error: "상품을 찾을 수 없어요.",
      customer: null,
    };
  }

  // 5. 재고 확인 (stock 컬럼이 있는 경우에만 체크)
  const stock: number | null =
    typeof (product as any).stock === "number" ? (product as any).stock : null;

  if (stock !== null && stock < quantity) {
    return {
      ok: false,
      error: `재고가 부족해요 (현재 재고: ${stock}개)`,
      customer: null,
    };
  }

  // 6. 총 금액 계산
  const price: number = (product as any).price ?? 0;
  const totalPrice = price * quantity;

  // 토스페이먼츠 결제 요청을 위해 주문 ID/주문명 생성
  const orderId = `CHAT_${Date.now()}_${product.id}`;
  const orderName = `${product.name} ${quantity}개`;

  // payments 테이블 저장용 주문 정보 준비
  const paymentItem: PaymentItem = {
    product_id: product.id as number,
    product_name: product.name as string,
    product_image: (product as any).image || "",
    price: price,
    quantity: quantity,
  };

  // 현재 로그인된 사용자 확인 (결제 성공 페이지에서 payments 테이블 저장용)
  let userId: string | null = null;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    userId = user?.id || null;
  } catch (err) {
    // 로그인되지 않은 경우 무시 (성공 페이지에서 이메일로 사용자 찾기 시도)
    console.log("현재 로그인된 사용자 없음 (결제 성공 페이지에서 재시도):", err);
  }

  // 로컬 스토리지에 주문 정보 저장 (결제 성공 페이지에서 payments 테이블에 저장하기 위함)
  const orderData = {
    orderId,
    userId: userId || finalEmail, // user_id가 없으면 이메일을 임시 식별자로 사용 (성공 페이지에서 실제 user_id 찾기)
    items: [paymentItem],
    totalAmount: totalPrice,
    customerEmail: finalEmail,
    customerName: finalName,
  };

  if (typeof window !== "undefined") {
    localStorage.setItem(`order_${orderId}`, JSON.stringify(orderData));
  }

  // 결제 요청 (기존 웹사이트의 requestPayment 재활용)
  try {
    await requestPayment(totalPrice, orderId, orderName, finalName, finalEmail);

    // 주의: 토스페이먼츠는 결제 성공 시 /payment/success 로 리다이렉트되므로
    // 실제 DB 저장(payments 테이블, stock 감소)은 성공 페이지에서 처리하는 것이 안전합니다.
    return {
      ok: true,
      message: `${product.name} ${quantity}개 주문을 위한 결제 페이지로 이동합니다.`,
      customer: {
        id: existingCustomer?.id ?? null,
        email: finalEmail,
        name: finalName,
      },
      order: {
        customer_name: finalName,
        customer_email: finalEmail,
        product_id: product.id as number,
        product_name: product.name as string,
        product_image: (product as any).image || "",
        quantity,
        total_price: totalPrice,
      },
    };
  } catch (error: any) {
    console.error("결제 요청 중 오류:", error);

    // 에러 발생 시 로컬 스토리지에서 주문 정보 제거
    if (typeof window !== "undefined") {
      localStorage.removeItem(`order_${orderId}`);
    }

    const isUserCancel = error?.code === "USER_CANCEL";

    return {
      ok: false,
      error: isUserCancel ? "결제가 취소되었습니다." : "결제 중 오류가 발생했습니다. 다시 시도해주세요.",
      customer: null,
    };
  }
};

