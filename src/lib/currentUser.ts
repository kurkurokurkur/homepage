// 챗봇 및 애플리케이션 전역에서 사용할 현재 사용자 이메일
// 초기값은 null이며, 로그인/로그아웃 시 이 값을 업데이트해서 사용합니다.

import { supabase } from "@/lib/supabase";

export let currentUserEmail: string | null = null;

// 선택사항: 다른 곳에서 안전하게 값을 변경할 수 있도록 setter도 제공합니다.
export const setCurrentUserEmail = (email: string | null) => {
  currentUserEmail = email;
};

// 문자열 또는 JSON 문자열에서 이메일 주소를 추출하는 유틸 함수
const extractEmailFromStoredValue = (value: string | null): string | null => {
  if (!value) return null;

  // 그냥 이메일 문자열로 저장된 경우
  if (value.includes("@") && !value.trim().startsWith("{")) {
    return value;
  }

  // JSON 형태로 저장된 경우 (예: { "email": "..." } 혹은 { "user": { email: "..." } })
  try {
    const parsed = JSON.parse(value);

    if (typeof parsed === "string" && parsed.includes("@")) {
      return parsed;
    }

    if (parsed?.email && typeof parsed.email === "string") {
      return parsed.email;
    }

    if (parsed?.user?.email && typeof parsed.user.email === "string") {
      return parsed.user.email;
    }
  } catch {
    // 파싱 실패 시 무시
  }

  return null;
};

// 챗봇 시작 시 로그인 정보를 확인하고 currentUserEmail을 세팅하는 함수
export const initializeCurrentUserEmail = async () => {
  try {
    let email: string | null = null;

    // 1. localStorage에서 user 또는 userInfo 찾기
    if (typeof window !== "undefined") {
      const localUser = extractEmailFromStoredValue(localStorage.getItem("user"));
      const localUserInfo = extractEmailFromStoredValue(localStorage.getItem("userInfo"));

      email = localUser || localUserInfo;

      // 2. sessionStorage에서 user 또는 userInfo 찾기 (아직 못 찾았을 때만)
      if (!email) {
        const sessionUser = extractEmailFromStoredValue(sessionStorage.getItem("user"));
        const sessionUserInfo = extractEmailFromStoredValue(sessionStorage.getItem("userInfo"));

        email = sessionUser || sessionUserInfo;
      }
    }

    // 3. Supabase Auth 세션에서 user.email 찾기 (아직 못 찾았을 때만)
    if (!email) {
      const { data } = await supabase.auth.getSession();
      email = data.session?.user?.email ?? null;
    }

    if (email) {
      setCurrentUserEmail(email);
      console.log(`로그인 이메일: ${email}`);
    } else {
      setCurrentUserEmail(null);
      console.log("로그인 정보 없음");
    }
  } catch (error) {
    console.error("로그인 정보 확인 중 오류:", error);
    setCurrentUserEmail(null);
    console.log("로그인 정보 없음");
  }
};

