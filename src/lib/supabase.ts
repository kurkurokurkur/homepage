import { createClient } from "@supabase/supabase-js";

// TODO: 테스트용 하드코딩 키입니다.
// 실제 서비스 배포 시에는 환경변수(.env)로 분리하고,
// Supabase 대시보드에서 새 anon 키를 발급받아 사용하세요.
const supabaseUrl = "https://gvlnmacsyhbrihzzzalw.supabase.co";
const supabaseAnonKey =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd2bG5tYWNzeWhicmloenp6YWx3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzIwMDUyOTksImV4cCI6MjA4NzU4MTI5OX0.429GshpTaz427bW5xnER3nR-QmTAQVp9tIq8e7nldOA";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
