import { useState, useEffect, useRef } from "react";
import { MessageCircle, X, Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { saerch_products, Product } from "@/lib/products";
import { initializeCurrentUserEmail, currentUserEmail } from "@/lib/currentUser";
import { setLastSearchResults } from "@/lib/lastSearchResults";
import { create_order } from "@/lib/orders";
import { lastSearchResults } from "@/lib/lastSearchResults";
import deskMatImage from "@/assets/products/desk-mat.jpg";
import monitorShelfImage from "@/assets/products/monitor-shelf.jpg";
import storageBoxImage from "@/assets/products/storage-box.jpg";
import rgbLightImage from "@/assets/products/rgb-light.jpg";
import cableHolderImage from "@/assets/products/cable-holder.jpg";

interface Message {
  id: string;
  message: string;
  sender: "user" | "bot";
  created_at: string;
}

// OpenAI API 키는 환경변수에서 가져옵니다
const OPENAI_API_KEY = import.meta.env.VITE_OPENAI_API_KEY;

const ChatWidget = () => {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [lastSearchQuery, setLastSearchQuery] = useState<string | null>(null);
  const { user } = useAuth();
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  // Supabase에 저장된 로컬 경로 이미지를 실제 번들된 에셋으로 매핑
  const resolveProductImage = (image: string) => {
    switch (image) {
      case "/assets/products/desk-mat.jpg":
        return deskMatImage;
      case "/assets/products/monitor-shelf.jpg":
        return monitorShelfImage;
      case "/assets/products/storage-box.jpg":
        return storageBoxImage;
      case "/assets/products/rgb-light.jpg":
        return rgbLightImage;
      case "/assets/products/cable-holder.jpg":
        return cableHolderImage;
      default:
        return image;
    }
  };

  // OpenAI에 보낼 시스템 프롬프트에 currentUserEmail 정보를 반영
  const getUserEmailInstruction = () => {
    if (currentUserEmail) {
      return `사용자 이메일은 이미 확인되었습니다: ${currentUserEmail} 이메일을 다시 묻지 마세요.
customers 테이블에 이 이메일이 없으면 이름만 물어보세요.`;
    }

    return `주문할 때 이메일을 먼저 물어보세요.
그 이메일로 customers 테이블을 조회해서
고객 정보가 없으면 이름도 물어보세요.`;
  };

  // 세션 ID 생성 (브라우저별 고유값)
  const getInitialSessionId = () => {
    if (typeof window === "undefined") return "";

    let sessionId = localStorage.getItem("chat_session_id");
    if (!sessionId) {
      sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      localStorage.setItem("chat_session_id", sessionId);
    }
    return sessionId;
  };

  const sessionIdRef = useRef<string>(getInitialSessionId());

  // 챗봇이 시작될 때 로그인 정보를 확인
  useEffect(() => {
    initializeCurrentUserEmail();
  }, []);

  // 채팅 히스토리 로드
  useEffect(() => {
    if (open) {
      loadChatHistory();
    }
  }, [open, user]);

  // 메시지가 추가될 때마다 스크롤
  useEffect(() => {
    if (scrollAreaRef.current) {
      const scrollContainer = scrollAreaRef.current.querySelector('[data-radix-scroll-area-viewport]');
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight;
      }
    }
  }, [messages]);

  const loadChatHistory = async () => {
    try {
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("session_id", sessionIdRef.current)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("채팅 히스토리 로드 오류:", error);
        return;
      }

      if (data) {
        setMessages(data.map((msg) => ({
          id: msg.id,
          message: msg.message,
          sender: msg.sender as "user" | "bot",
          created_at: msg.created_at,
        })));
      }
    } catch (error) {
      console.error("채팅 히스토리 로드 중 오류:", error);
    }
  };

  const saveMessage = async (message: string, sender: "user" | "bot") => {
    try {
      const { error } = await supabase.from("chat_messages").insert({
        user_id: user?.id || null,
        session_id: sessionIdRef.current,
        message,
        sender,
      });

      if (error) {
        console.error("메시지 저장 오류:", error);
      }
    } catch (error) {
      console.error("메시지 저장 중 오류:", error);
    }
  };

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userMessage = input.trim();
    setInput("");
    setLoading(true);

    // 사용자 메시지 추가
    const userMsg: Message = {
      id: `user_${Date.now()}`,
      message: userMessage,
      sender: "user",
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    await saveMessage(userMessage, "user");

    if (!OPENAI_API_KEY) {
      const errorMsg: Message = {
        id: `error_${Date.now()}`,
        message: "OpenAI API 키가 설정되지 않았습니다. 환경 변수 VITE_OPENAI_API_KEY를 설정해주세요.",
        sender: "bot",
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errorMsg]);
      setLoading(false);
      return;
    }

    try {
      // OpenAI API 호출
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: "gpt-4o",
          messages: [
            {
              role: "system",
              content: `당신은 STUDIO 101의 친절한 쇼핑 어시스턴트입니다. 
사용자가 상품을 찾거나 질문할 때 도와드립니다.

중요: 상품을 언급하거나 추천할 때는 반드시 saerch_products 함수를 사용하세요.
상품 이름, 카테고리, 설명을 말할 때도 무조건 saerch_products 함수를 먼저 호출해서
상품 정보를 카드 형태로 보여줘야 합니다. 텍스트로만 설명하지 마세요.

사용자가 주문을 원할 때는 create_order 함수를 사용하여 주문을 진행하세요.
한국어로 친절하고 자연스럽게 대답해주세요.

${getUserEmailInstruction()}

번호 인식 규칙:
- "1번", "첫 번째"라고 말하면 lastSearchResults[0]의 id를 product_id로 사용하세요.
- "2번", "두 번째"라고 말하면 lastSearchResults[1]의 id를 product_id로 사용하세요.
수량 인식 규칙:
- "2개"라고 말하면 quantity: 2 로 인식하세요.
- "세 개"라고 말하면 quantity: 3 으로 인식하세요.
예외 처리:
- lastSearchResults가 비어있거나 충분한 길이가 아닐 때 사용자가 "1번", "2번" 등으로 선택하려고 하면
  "먼저 상품을 검색해주세요."라고 안내하세요.`,
            },
            ...messages.map((msg) => ({
              role: msg.sender === "user" ? "user" : "assistant",
              content: msg.message,
            })),
            {
              role: "user",
              content: userMessage,
            },
          ],
          tools: [
            {
              type: "function",
              function: {
                name: "saerch_products",
                description: "사용자가 상품 이름을 말하면 Supabase 'products' 테이블에서 검색하여 결과를 반환합니다. 사용자가 상품을 찾고 있을 때 이 함수를 사용하세요.",
                parameters: {
                  type: "object",
                  properties: {
                    productName: {
                      type: "string",
                      description: "검색할 상품 이름 (예: '데스크 매트', 'LED 라이트', '수납함' 등)",
                    },
                  },
                  required: ["productName"],
                },
              },
            },
            {
              type: "function",
              function: {
                name: "create_order",
                description: "상품을 주문하고 결제를 진행합니다.",
                parameters: {
                  type: "object",
                  properties: {
                    product_id: {
                      type: "number",
                      description: "주문할 상품 ID (예: lastSearchResults[0].id 또는 사용자가 '1번'이라고 말한 경우)",
                    },
                    quantity: {
                      type: "number",
                      description: "주문 수량 (예: 사용자가 '2개'라고 말한 경우 2)",
                    },
                    customer_email: {
                      type: "string",
                      description: "고객 이메일 (비로그인 사용자의 경우 AI가 물어봐서 받음)",
                    },
                    customer_name: {
                      type: "string",
                      description: "고객 이름 (customers 테이블에 없을 경우 AI가 물어봐서 받음)",
                    },
                  },
                  required: [],
                },
              },
            },
          ],
          tool_choice: "auto",
          temperature: 0.7,
        }),
      });

      if (!response.ok) {
        throw new Error(`OpenAI API 오류: ${response.statusText}`);
      }

      const data = await response.json();
      const choice = data.choices[0];

      // 함수 호출이 필요한 경우
      if (choice.message.tool_calls) {
        const toolCall = choice.message.tool_calls[0];
        if (toolCall.function.name === "saerch_products") {
          const args = JSON.parse(toolCall.function.arguments);
          const products = await saerch_products(args.productName);

          // 검색 결과를 카드 형태로 보여주기 위해 상태에 저장
          setSearchResults(products);
          setLastSearchQuery(args.productName);

          // 전역 lastSearchResults에도 동일한 검색 결과 저장
          // (예: 사용자가 "1번"이라고 말했을 때 lastSearchResults[0] 사용)
          setLastSearchResults(products);

          // 함수 결과를 포함하여 다시 API 호출
          const finalResponse = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
              model: "gpt-4o",
              messages: [
                {
                  role: "system",
                  content: `당신은 STUDIO 101의 친절한 쇼핑 어시스턴트입니다. 
사용자가 상품을 찾거나 질문할 때 도와드립니다.

중요: 상품을 언급하거나 추천할 때는 반드시 saerch_products 함수를 사용하세요.
상품 이름, 카테고리, 설명을 말할 때도 무조건 saerch_products 함수를 먼저 호출해서
상품 정보를 카드 형태로 보여줘야 합니다. 텍스트로만 설명하지 마세요.

상품 검색 결과를 바탕으로 사용자에게 친절하게 상품을 소개해주세요.
사용자가 주문을 원할 때는 create_order 함수를 사용하여 주문을 진행하세요.
한국어로 자연스럽게 대답해주세요.

${getUserEmailInstruction()}

번호 인식 규칙:
- "1번", "첫 번째"라고 말하면 lastSearchResults[0]의 id를 product_id로 사용하세요.
- "2번", "두 번째"라고 말하면 lastSearchResults[1]의 id를 product_id로 사용하세요.
수량 인식 규칙:
- "2개"라고 말하면 quantity: 2 로 인식하세요.
- "세 개"라고 말하면 quantity: 3 으로 인식하세요.
예외 처리:
- lastSearchResults가 비어있거나 충분한 길이가 아닐 때 사용자가 "1번", "2번" 등으로 선택하려고 하면
  "먼저 상품을 검색해주세요."라고 안내하세요.`,
                },
                ...messages.map((msg) => ({
                  role: msg.sender === "user" ? "user" : "assistant",
                  content: msg.message,
                })),
                {
                  role: "user",
                  content: userMessage,
                },
                choice.message,
                {
                  role: "tool",
                  tool_call_id: toolCall.id,
                  content: JSON.stringify({
                    products: products.map((p) => ({
                      id: p.id,
                      name: p.name,
                      description: p.description,
                      price: p.price,
                      category: p.category,
                    })),
                  }),
                },
              ],
              temperature: 0.7,
            }),
          });

          const finalData = await finalResponse.json();
          const botMessage = finalData.choices[0].message.content;

          const botMsg: Message = {
            id: `bot_${Date.now()}`,
            message: botMessage,
            sender: "bot",
            created_at: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, botMsg]);
          await saveMessage(botMessage, "bot");
        } else if (toolCall.function.name === "create_order") {
          const args = JSON.parse(toolCall.function.arguments);

          // product_id가 없고 lastSearchResults가 있으면 번호로 인식
          let productId = args.product_id;
          if (!productId && lastSearchResults.length > 0) {
            // AI가 "1번"이라고 했을 때 lastSearchResults[0].id 사용
            // 여기서는 AI가 이미 번호를 product_id로 변환했을 것으로 가정
            // 만약 여전히 없으면 에러 메시지 반환
            const botMsg: Message = {
              id: `bot_${Date.now()}`,
              message: "상품 번호를 알려주세요. 먼저 상품을 검색한 후 '1번', '2번' 등으로 선택해주세요.",
              sender: "bot",
              created_at: new Date().toISOString(),
            };
            setMessages((prev) => [...prev, botMsg]);
            await saveMessage(botMsg.message, "bot");
            setLoading(false);
            return;
          }

          // create_order 함수 호출
          const orderResult = await create_order({
            product_id: productId,
            quantity: args.quantity || 1,
            customer_email: args.customer_email || null,
            customer_name: args.customer_name || null,
          });

          // 함수 결과를 포함하여 다시 API 호출
          const finalResponse = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
              model: "gpt-4o",
              messages: [
                {
                  role: "system",
                  content: `당신은 STUDIO 101의 친절한 쇼핑 어시스턴트입니다. 
사용자가 상품을 찾거나 질문할 때 도와드립니다.

중요: 상품을 언급하거나 추천할 때는 반드시 saerch_products 함수를 사용하세요.
상품 이름, 카테고리, 설명을 말할 때도 무조건 saerch_products 함수를 먼저 호출해서
상품 정보를 카드 형태로 보여줘야 합니다. 텍스트로만 설명하지 마세요.

주문 결과를 바탕으로 사용자에게 친절하게 안내해주세요.
주문이 성공하면 결제 페이지로 이동한다는 것을 알려주세요.
한국어로 자연스럽게 대답해주세요.

${getUserEmailInstruction()}

번호 인식 규칙:
- "1번", "첫 번째"라고 말하면 lastSearchResults[0]의 id를 product_id로 사용하세요.
- "2번", "두 번째"라고 말하면 lastSearchResults[1]의 id를 product_id로 사용하세요.
수량 인식 규칙:
- "2개"라고 말하면 quantity: 2 로 인식하세요.
- "세 개"라고 말하면 quantity: 3 으로 인식하세요.
예외 처리:
- lastSearchResults가 비어있거나 충분한 길이가 아닐 때 사용자가 "1번", "2번" 등으로 선택하려고 하면
  "먼저 상품을 검색해주세요."라고 안내하세요.`,
                },
                ...messages.map((msg) => ({
                  role: msg.sender === "user" ? "user" : "assistant",
                  content: msg.message,
                })),
                {
                  role: "user",
                  content: userMessage,
                },
                choice.message,
                {
                  role: "tool",
                  tool_call_id: toolCall.id,
                  content: JSON.stringify({
                    ok: orderResult.ok,
                    error: orderResult.error || null,
                    message: orderResult.message || null,
                    order: orderResult.order || null,
                  }),
                },
              ],
              temperature: 0.7,
            }),
          });

          const finalData = await finalResponse.json();
          const botMessage = finalData.choices[0].message.content;

          const botMsg: Message = {
            id: `bot_${Date.now()}`,
            message: botMessage,
            sender: "bot",
            created_at: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, botMsg]);
          await saveMessage(botMessage, "bot");
        }
      } else {
        // 일반 응답
        const botMessage = choice.message.content;

        const botMsg: Message = {
          id: `bot_${Date.now()}`,
          message: botMessage,
          sender: "bot",
          created_at: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, botMsg]);
        await saveMessage(botMessage, "bot");

        // 일반 응답에서도 상품 이름이 언급되었는지 확인하고 자동으로 검색
        // 주요 상품 키워드 감지
        const productKeywords = [
          "데스크 매트", "마우스 패드", "수납함", "LED", "라이트", "스탠드", "받침대",
          "케이블", "허브", "조명", "키보드", "마우스", "웹캠", "스피커", "선반",
          "오거나이저", "트레이", "서랍", "팬", "이어폰", "헤드폰"
        ];

        const mentionedKeyword = productKeywords.find(keyword => 
          botMessage.toLowerCase().includes(keyword.toLowerCase())
        );

        if (mentionedKeyword && searchResults.length === 0) {
          // 상품이 언급되었는데 카드가 없으면 자동으로 검색
          try {
            const autoProducts = await saerch_products(mentionedKeyword);
            if (autoProducts.length > 0) {
              setSearchResults(autoProducts);
              setLastSearchQuery(mentionedKeyword);
              setLastSearchResults(autoProducts);
            }
          } catch (err) {
            console.log("자동 상품 검색 실패:", err);
          }
        }
      }
    } catch (error) {
      console.error("채팅 오류:", error);
      const errorMsg: Message = {
        id: `error_${Date.now()}`,
        message: "죄송합니다. 오류가 발생했습니다. 다시 시도해주세요.",
        sender: "bot",
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errorMsg]);
      await saveMessage(errorMsg.message, "bot");
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          size="icon"
          className="fixed bottom-6 right-6 z-50 h-14 w-14 rounded-full shadow-lg"
        >
          <MessageCircle className="h-6 w-6" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col">
        <SheetHeader className="px-6 py-4 border-b">
          <SheetTitle>채팅 상담</SheetTitle>
        </SheetHeader>
        <ScrollArea ref={scrollAreaRef} className="flex-1 px-6 py-4">
          <div className="space-y-4">
            {messages.length === 0 && (
              <div className="text-center text-muted-foreground py-8">
                <MessageCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>안녕하세요! 무엇을 도와드릴까요?</p>
                <p className="text-sm mt-2">상품 검색, 문의사항 등 무엇이든 물어보세요.</p>
              </div>
            )}
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[80%] rounded-lg px-4 py-2 ${
                    msg.sender === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  }`}
                >
                  <p className="text-sm whitespace-pre-wrap">{msg.message}</p>
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-muted rounded-lg px-4 py-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </div>
              </div>
            )}

            {/* 상품 검색 결과 카드 그리드 */}
            {searchResults.length > 0 && (
              <div className="mt-6 space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold">검색된 상품</h3>
                  {lastSearchQuery && (
                    <span className="text-xs text-muted-foreground">
                      "{lastSearchQuery}" 검색 결과 {searchResults.length}개
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {searchResults.map((product, index) => (
                    <div
                      key={product.id}
                      className="flex flex-col rounded-lg border bg-card p-3 shadow-sm transition hover:shadow-md"
                    >
                      {/* 번호 */}
                      <div className="mb-1 text-xs font-medium text-muted-foreground">
                        #{index + 1}
                      </div>

                      {/* 이미지 (있으면) */}
                      {product.image && (
                        <div className="mb-2 aspect-video w-full overflow-hidden rounded-md bg-muted">
                          <img
                            src={resolveProductImage(product.image)}
                            alt={product.name}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}

                      {/* 이름 */}
                      <h4 className="mb-1 line-clamp-2 text-sm font-semibold">
                        {product.name}
                      </h4>

                      {/* 가격 (천 단위 콤마) */}
                      <p className="mb-1 text-sm font-medium text-primary">
                        {product.price.toLocaleString("ko-KR")}
                        <span className="ml-1 text-xs text-muted-foreground">원</span>
                      </p>

                      {/* 재고 수량 */}
                      <p className="mt-auto text-xs text-muted-foreground">
                        재고 수량:{" "}
                        {typeof (product as any).stock === "number"
                          ? `${(product as any).stock.toLocaleString("ko-KR")}개`
                          : "정보 없음"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
        <div className="border-t px-6 py-4">
          <div className="flex gap-2">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="메시지를 입력하세요..."
              disabled={loading}
              className="flex-1"
            />
            <Button onClick={handleSend} disabled={loading || !input.trim()} size="icon">
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default ChatWidget;

