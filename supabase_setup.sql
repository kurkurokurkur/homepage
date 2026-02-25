-- ============================================
-- STUDIO 101 Supabase 데이터베이스 설정
-- ============================================

-- 1. profiles 테이블 생성
-- 사용자 프로필 정보를 저장하는 테이블
CREATE TABLE IF NOT EXISTS profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  name TEXT,
  email TEXT,
  avatar_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. products 테이블 생성
-- 상품 정보를 저장하는 테이블
CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  image TEXT NOT NULL,
  price INTEGER NOT NULL,
  category TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. chat_messages 테이블 생성
-- 채팅 메시지를 저장하는 테이블
CREATE TABLE IF NOT EXISTS chat_messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  message TEXT NOT NULL,
  sender TEXT NOT NULL CHECK (sender IN ('user', 'bot')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. customers 테이블 생성
-- 고객 정보를 저장하는 테이블 (비로그인 사용자도 주문 가능)
CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. payments 테이블 생성
-- 결제 내역을 저장하는 테이블
CREATE TABLE IF NOT EXISTS payments (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  items JSONB NOT NULL,
  total_amount INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. 인덱스 생성 (성능 최적화)
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_created_at ON products(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session_id ON chat_messages(session_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_created_at ON chat_messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_user_id ON chat_messages(user_id);
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_created_at ON payments(created_at DESC);

-- 7. Row Level Security (RLS) 활성화
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

-- 7. profiles 테이블 RLS 정책

-- 사용자는 자신의 프로필만 조회 가능
DROP POLICY IF EXISTS "Users can view their own profile" ON profiles;
CREATE POLICY "Users can view their own profile"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

-- 사용자는 자신의 프로필만 수정 가능
DROP POLICY IF EXISTS "Users can update their own profile" ON profiles;
CREATE POLICY "Users can update their own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id);

-- 새 사용자 가입 시 자동으로 프로필 생성 (트리거 사용)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 트리거 생성: 새 사용자 가입 시 자동으로 프로필 생성
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- updated_at 자동 업데이트 함수
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- products 테이블 updated_at 자동 업데이트 트리거
DROP TRIGGER IF EXISTS update_products_updated_at ON products;
CREATE TRIGGER update_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- customers 테이블 updated_at 자동 업데이트 트리거
DROP TRIGGER IF EXISTS update_customers_updated_at ON customers;
CREATE TRIGGER update_customers_updated_at
  BEFORE UPDATE ON customers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 8. products 테이블 RLS 정책

-- 모든 사용자는 상품 정보를 조회 가능
DROP POLICY IF EXISTS "Anyone can view products" ON products;
CREATE POLICY "Anyone can view products"
  ON products FOR SELECT
  USING (true);

-- 관리자만 상품 추가 가능
DROP POLICY IF EXISTS "Admins can insert products" ON products;
CREATE POLICY "Admins can insert products"
  ON products FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM auth.users
      WHERE auth.users.id = auth.uid()
      AND auth.users.raw_user_meta_data->>'role' = 'admin'
    )
  );

-- 관리자만 상품 수정 가능
DROP POLICY IF EXISTS "Admins can update products" ON products;
CREATE POLICY "Admins can update products"
  ON products FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM auth.users
      WHERE auth.users.id = auth.uid()
      AND auth.users.raw_user_meta_data->>'role' = 'admin'
    )
  );

-- 관리자만 상품 삭제 가능
DROP POLICY IF EXISTS "Admins can delete products" ON products;
CREATE POLICY "Admins can delete products"
  ON products FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM auth.users
      WHERE auth.users.id = auth.uid()
      AND auth.users.raw_user_meta_data->>'role' = 'admin'
    )
  );

-- 9. chat_messages 테이블 RLS 정책

-- 모든 사용자는 자신의 채팅 메시지를 조회 가능
DROP POLICY IF EXISTS "Users can view their own chat messages" ON chat_messages;
CREATE POLICY "Users can view their own chat messages"
  ON chat_messages FOR SELECT
  USING (
    user_id IS NULL OR 
    auth.uid() = user_id OR
    sender = 'bot'
  );

-- 모든 사용자는 채팅 메시지를 추가 가능 (비로그인 사용자도 가능)
DROP POLICY IF EXISTS "Anyone can insert chat messages" ON chat_messages;
CREATE POLICY "Anyone can insert chat messages"
  ON chat_messages FOR INSERT
  WITH CHECK (true);

-- 10. customers 테이블 RLS 정책

-- 모든 사용자는 고객 정보를 조회 가능 (이메일로 조회)
DROP POLICY IF EXISTS "Anyone can view customers" ON customers;
CREATE POLICY "Anyone can view customers"
  ON customers FOR SELECT
  USING (true);

-- 모든 사용자는 고객 정보를 추가 가능 (주문 시 자동 생성)
DROP POLICY IF EXISTS "Anyone can insert customers" ON customers;
CREATE POLICY "Anyone can insert customers"
  ON customers FOR INSERT
  WITH CHECK (true);

-- 모든 사용자는 고객 정보를 수정 가능 (이름 업데이트 등)
DROP POLICY IF EXISTS "Anyone can update customers" ON customers;
CREATE POLICY "Anyone can update customers"
  ON customers FOR UPDATE
  USING (true);

-- 11. payments 테이블 RLS 정책

-- 사용자는 자신의 결제 내역만 조회 가능
DROP POLICY IF EXISTS "Users can view their own payments" ON payments;
CREATE POLICY "Users can view their own payments"
  ON payments FOR SELECT
  USING (auth.uid() = user_id);

-- 사용자는 자신의 결제만 추가 가능
DROP POLICY IF EXISTS "Users can insert their own payments" ON payments;
CREATE POLICY "Users can insert their own payments"
  ON payments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- 관리자는 모든 결제 내역 조회 가능 (선택사항)
-- CREATE POLICY "Admins can view all payments"
--   ON payments FOR SELECT
--   USING (
--     EXISTS (
--       SELECT 1 FROM auth.users
--       WHERE auth.users.id = auth.uid()
--       AND auth.users.raw_user_meta_data->>'role' = 'admin'
--     )
--   );

-- 12. 함수 생성: 상품별 결제 횟수 집계 (제거됨 - 보안상 클라이언트에서 직접 계산)
-- SECURITY DEFINER 경고를 피하기 위해 함수 대신 클라이언트에서 직접 계산합니다.
-- 주의: 이 함수는 보안상 제거되었습니다. 
-- 대신 클라이언트 측에서 getProductPurchaseCounts() 함수를 사용하세요.

-- 13. 뷰 생성: 상품별 통계 (제거됨 - 보안상 클라이언트에서 직접 계산)
-- SECURITY DEFINER 경고를 피하기 위해 뷰를 제거합니다.
-- 주의: 이 뷰는 보안상 제거되었습니다.
-- 대신 클라이언트 측에서 getProductPurchaseCounts() 함수를 사용하세요.

-- 기존 뷰가 있다면 삭제
DROP VIEW IF EXISTS product_statistics;

-- 14. 주석 추가
COMMENT ON TABLE profiles IS '사용자 프로필 정보를 저장하는 테이블';
COMMENT ON COLUMN profiles.id IS '사용자 ID (auth.users 참조)';
COMMENT ON COLUMN profiles.name IS '사용자 이름';
COMMENT ON COLUMN profiles.email IS '사용자 이메일';
COMMENT ON COLUMN profiles.avatar_url IS '프로필 사진 URL';
COMMENT ON COLUMN profiles.created_at IS '프로필 생성 시간';
COMMENT ON COLUMN profiles.updated_at IS '프로필 수정 시간';

COMMENT ON TABLE products IS '상품 정보를 저장하는 테이블';
COMMENT ON COLUMN products.id IS '상품 고유 ID';
COMMENT ON COLUMN products.name IS '상품 이름';
COMMENT ON COLUMN products.description IS '상품 설명';
COMMENT ON COLUMN products.image IS '상품 이미지 URL';
COMMENT ON COLUMN products.price IS '상품 가격 (원 단위)';
COMMENT ON COLUMN products.category IS '상품 카테고리';
COMMENT ON COLUMN products.created_at IS '상품 생성 시간';
COMMENT ON COLUMN products.updated_at IS '상품 수정 시간';

COMMENT ON TABLE chat_messages IS '채팅 메시지를 저장하는 테이블';
COMMENT ON COLUMN chat_messages.id IS '메시지 고유 ID';
COMMENT ON COLUMN chat_messages.user_id IS '사용자 ID (비로그인 사용자는 NULL)';
COMMENT ON COLUMN chat_messages.session_id IS '채팅 세션 ID (브라우저별 고유값)';
COMMENT ON COLUMN chat_messages.message IS '메시지 내용';
COMMENT ON COLUMN chat_messages.sender IS '발신자 (user 또는 bot)';
COMMENT ON COLUMN chat_messages.created_at IS '메시지 생성 시간';

COMMENT ON TABLE customers IS '고객 정보를 저장하는 테이블 (비로그인 사용자도 주문 가능)';
COMMENT ON COLUMN customers.id IS '고객 고유 ID';
COMMENT ON COLUMN customers.email IS '고객 이메일 (고유값)';
COMMENT ON COLUMN customers.name IS '고객 이름';
COMMENT ON COLUMN customers.created_at IS '고객 정보 생성 시간';
COMMENT ON COLUMN customers.updated_at IS '고객 정보 수정 시간';

COMMENT ON TABLE payments IS '사용자 결제 내역을 저장하는 테이블';
COMMENT ON COLUMN payments.id IS '결제 고유 ID';
COMMENT ON COLUMN payments.user_id IS '결제한 사용자 ID (auth.users 참조)';
COMMENT ON COLUMN payments.items IS '결제한 상품 목록 (JSON 배열)';
COMMENT ON COLUMN payments.total_amount IS '총 결제 금액 (원 단위)';
COMMENT ON COLUMN payments.created_at IS '결제 생성 시간';

-- ============================================
-- 테스트 데이터 삽입 (개발용, 선택사항)
-- ============================================
-- 주의: 실제 프로덕션에서는 이 부분을 제거하거나 주석 처리하세요

-- 테스트 데이터는 실제 사용자 ID가 필요하므로
-- Supabase 대시보드에서 직접 삽입하거나
-- 애플리케이션을 통해 생성하는 것을 권장합니다.

-- ============================================
-- products 테이블 테스트용 더미 데이터 삽입
-- 프론트엔드 src/data/products.ts 와 동일한 상품 구성
-- ============================================
INSERT INTO products (name, description, image, price, category)
VALUES
  (
    '무선 충전 모듈형 펠트 데스크 매트',
    '포근한 펠트 감성에 마그네틱 무선 충전기를 톡! 복잡한 선 없이 스마트폰부터 이어폰까지 한 번에 정리하고, 당신의 1평 책상을 프리미엄 스튜디오로 바꿔보세요!',
    '/assets/products/desk-mat.jpg',
    89000,
    'desk-mats'
  ),
  (
    '모니터 상단 ''스마트 스페이스'' 선반',
    '모니터 위 숨겨진 15cm를 찾아드려요! 바닥에 굴러다니던 외장하드와 피규어를 위로 쓱- 올리면 좁았던 내 책상이 마법처럼 넓어지는 기적!',
    '/assets/products/monitor-shelf.jpg',
    49000,
    'stands'
  ),
  (
    '클램프식 ''회전형'' 언더 데스크 수납함',
    '구멍 뚫지 말고 슥- 돌려서 깔끔하게 숨기세요! 책상 위 잡동사니를 360도 회전 수납함 속에 쏙 넣으면, 1초 만에 미니멀 스튜디오 데스크가 탄생합니다!',
    '/assets/products/storage-box.jpg',
    39000,
    'storage'
  ),
  (
    '사운드 반응형 RGB LED 라이트 바 (AI 연동)',
    '분위기 깡패 등장! 음악과 목소리에 반응해서 화려하게 춤추는 RGB 라이트가 당신의 작업실을 완벽한 핫플레이스로 바꿔줄 거예요!',
    '/assets/products/rgb-light.jpg',
    59000,
    'lighting'
  ),
  (
    '투명 아크릴 ''모듈형'' 케이블 홀더',
    '데스크테리어의 완성은 한 끗 차이! 뱀처럼 꼬여있는 지저분한 케이블들을 투명하고 영롱한 홀더로 꽉 잡아주세요!',
    '/assets/products/cable-holder.jpg',
    19000,
    'storage'
  ),
  (
    '알루미늄 노트북 스탠드 (각도 조절형)',
    '목과 어깨를 구해주는 히어로! 노트북을 눈높이로 올려주는 알루미늄 스탠드로 하루 종일 편안하게 작업하세요. 각도는 내 마음대로!',
    'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=800&h=800&fit=crop',
    69000,
    'stands'
  ),
  (
    '게이밍 마우스 패드 (대형 사이즈)',
    '부드러운 움직임의 시작! 넓은 공간에서 자유롭게 움직이는 마우스 패드로 게임도 작업도 더욱 정확하게! 미끄럼 방지 처리 완료!',
    'https://images.unsplash.com/photo-1600080972464-8e5f35f63d08?w=800&h=800&fit=crop',
    29000,
    'desk-mats'
  ),
  (
    'USB-C 멀티 허브 (7in1)',
    '포트 부족의 해결사! USB-C, HDMI, SD카드 슬롯까지 한 번에! 노트북 하나로 모든 기기를 연결하는 마법의 허브!',
    'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?w=800&h=800&fit=crop',
    45000,
    'accessories'
  ),
  (
    '스마트 LED 책상 조명 (무선 충전 내장)',
    '밝기와 색온도 조절이 자유로운 스마트 조명! 무선 충전 패드까지 내장되어 있어 스마트폰도 충전하고 책상도 밝히는 일석이조!',
    'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?w=800&h=800&fit=crop',
    79000,
    'lighting'
  ),
  (
    '모니터 암 (듀얼 모니터 지원)',
    '책상 공간을 두 배로! 모니터를 공중에 띄워서 책상 위 공간을 확보하세요. 듀얼 모니터도 자유롭게 배치 가능!',
    'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=800&h=800&fit=crop',
    129000,
    'stands'
  ),
  (
    '키보드 받침대 (목받침 포함)',
    '손목과 목을 동시에 케어! 키보드를 올려서 타이핑 자세를 개선하고, 목받침까지 있어 장시간 작업도 편안하게!',
    'https://images.unsplash.com/photo-1558618047-3c8c76ca7d13?w=800&h=800&fit=crop',
    35000,
    'stands'
  ),
  (
    '무선 블루투스 마우스 (인체공학형)',
    '손에 착 달라붙는 편안함! 인체공학 디자인으로 장시간 사용해도 손목이 편안한 무선 마우스. 배터리는 1년 사용 가능!',
    'https://images.unsplash.com/photo-1527814050087-3793815479db?w=800&h=800&fit=crop',
    89000,
    'accessories'
  ),
  (
    '헤드폰 스탠드 (무선 충전 + RGB)',
    '헤드폰도 예쁘게 보관하고, 무선 충전도 하고, RGB 조명까지! 데스크테리어의 완성은 바로 이거예요!',
    'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&h=800&fit=crop',
    55000,
    'lighting'
  ),
  (
    '스마트 플러그 (음성 제어)',
    '알렉사, 시리와 대화하듯이! 음성으로 전원을 켜고 끄는 스마트 플러그로 책상 조명부터 선풍기까지 스마트하게 관리하세요!',
    'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=800&h=800&fit=crop',
    25000,
    'accessories'
  ),
  (
    '데스크 오거나이저 트레이 (3단 수납)',
    '작은 물건도 깔끔하게! 연필, 클립, USB까지 책상 위 작은 물건들을 카테고리별로 정리하는 3단 수납 트레이!',
    'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?w=800&h=800&fit=crop',
    32000,
    'storage'
  ),
  (
    '무선 키보드 (저소음 기계식)',
    '타이핑의 쾌감을 느껴보세요! 저소음 기계식 키보드로 조용하면서도 만족스러운 타이핑 경험을! 무선으로 깔끔하게!',
    'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=800&h=800&fit=crop',
    149000,
    'accessories'
  ),
  (
    '모니터 받침대 (서랍형)',
    '모니터 아래 공간 활용 끝판왕! 모니터를 올리고 아래 공간은 서랍으로 활용하는 2in1 받침대! 작은 물건 보관의 달인!',
    'https://images.unsplash.com/photo-1586953208448-b95a79798f07?w=800&h=800&fit=crop',
    42000,
    'storage'
  ),
  (
    'USB 케이블 정리 클립 (10개 세트)',
    '케이블 정리의 달인! USB 케이블부터 충전선까지 깔끔하게 정리하는 클립 세트. 책상이 한눈에 보이는 기적!',
    'https://images.unsplash.com/photo-1614624532983-4ce03382d63d?w=800&h=800&fit=crop',
    12000,
    'storage'
  ),
  (
    '무선 이어폰 충전 도크 (3in1)',
    '이어폰, 워치, 스마트폰 한 번에! 3개 기기를 동시에 충전하는 무선 충전 도크. 책상 위 충전의 혁명!',
    'https://images.unsplash.com/photo-1606220945770-b5b6c2c55bf1?w=800&h=800&fit=crop',
    65000,
    'accessories'
  ),
  (
    '데스크 팬 (USB 무선)',
    '더위를 날려버리는 미니 선풍기! USB로 작동하는 조용한 데스크 팬으로 시원한 작업 환경을 만들어보세요!',
    'https://images.unsplash.com/photo-1524592094714-0f0654e20315?w=800&h=800&fit=crop',
    28000,
    'accessories'
  ),
  (
    '책상 하부 서랍 유닛 (롤러형)',
    '책상 아래 공간을 100% 활용! 롤러로 부드럽게 열리는 서랍 유닛으로 파일과 문서를 깔끔하게 정리하세요!',
    'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=800&h=800&fit=crop',
    75000,
    'storage'
  ),
  (
    '스마트 웹캠 (4K 자동 추적)',
    '화상회의의 프로! 4K 화질과 자동 추적 기능으로 언제 어디서나 완벽한 화상회의를! 프라이버시 커버까지 포함!',
    'https://images.unsplash.com/photo-1601972602237-8c79241f0c86?w=800&h=800&fit=crop',
    189000,
    'accessories'
  ),
  (
    '데스크 매트 확장형 (L자형)',
    '큰 책상도 한 번에! L자형 데스크 매트로 넓은 책상 전체를 감싸는 프리미엄 감성! 마우스 움직임도 부드럽게!',
    'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=800&h=800&fit=crop',
    95000,
    'desk-mats'
  ),
  (
    '무선 스피커 (RGB 조명 내장)',
    '음악과 빛의 하모니! RGB 조명이 음악에 맞춰 춤추는 무선 스피커로 작업실을 클럽처럼 만들어보세요!',
    'https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?w=800&h=800&fit=crop',
    125000,
    'lighting'
  );

-- ============================================
-- 확인 쿼리
-- ============================================

-- 테이블이 제대로 생성되었는지 확인
-- SELECT * FROM products LIMIT 10;
-- SELECT * FROM chat_messages LIMIT 10;
-- SELECT * FROM customers LIMIT 10;
-- SELECT * FROM payments LIMIT 10;

-- RLS 정책이 활성화되었는지 확인
-- SELECT tablename, policyname, permissive, roles, cmd, qual 
-- FROM pg_policies 
-- WHERE tablename IN ('products', 'chat_messages', 'customers', 'payments');

-- 상품별 결제 횟수 확인 (클라이언트에서 직접 계산)
-- 클라이언트 측 getProductPurchaseCounts() 함수를 사용하세요.
-- SELECT items FROM payments;

