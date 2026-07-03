import { Preset } from "./types";

export const PRESETS: Preset[] = [
  {
    id: "seo-writing",
    name: "✍️ Viết Bài Chuẩn SEO Chuyên Sâu",
    description: "Nhận một chủ đề thô, tự động tạo dàn ý, viết nháp chi tiết từng phần, tối ưu hóa mật độ từ khóa SEO và viết kết luận/kêu gọi hành động.",
    steps: [
      {
        id: "step-1",
        title: "1. Lập Đề Cương Chi Tiết",
        prompt: "Phân tích chủ đề người dùng gửi. Hãy tạo một đề cương/dàn ý chi tiết cho bài viết chuẩn SEO, gồm các thẻ heading H2, H3 cụ thể, mạch lạc và thu hút. Giải thích lý do lựa chọn bố cục này.",
        status: "idle",
        result: ""
      },
      {
        id: "step-2",
        title: "2. Viết Nháp Nội Dung Thô",
        prompt: "Dựa vào dàn ý đã lập ở bước 1, hãy viết nội dung nháp chi tiết cho từng phần. Đảm bảo ngôn từ lưu loát, chuyên nghiệp, giải thích sâu các luận điểm và duy trì giọng văn lôi cuốn.",
        status: "idle",
        result: ""
      },
      {
        id: "step-3",
        title: "3. Tối Ưu SEO & Từ Khóa",
        prompt: "Phân tích bài viết thô ở bước 2. Hãy bổ sung định hướng từ khóa liên quan, tối ưu hóa các thẻ meta title, meta description, bố trí từ khóa tự nhiên, viết thêm danh mục câu hỏi thường gặp (FAQ) có schema và định dạng bắt mắt.",
        status: "idle",
        result: ""
      },
      {
        id: "step-4",
        title: "4. Kiểm Tra & Viết Lời Kết (CTA)",
        prompt: "Đọc duyệt nội dung bước 3. Hãy tinh chỉnh từ ngữ mượt mà nhất. Thêm lời kết giàu cảm xúc và một phần kêu gọi hành động (Call to Action - CTA) mạnh mẽ nhắm tới đối tượng độc giả mục tiêu.",
        status: "idle",
        result: ""
      }
    ]
  },
  {
    id: "software-design",
    name: "💻 Thiết Kế Giải Pháp Phần Mềm",
    description: "Biến một mớ ý tưởng ban đầu thành tài liệu đặc tả phần mềm hoàn chỉnh bao gồm luồng dữ liệu, thiết kế database và kế hoạch kiểm thử.",
    steps: [
      {
        id: "soft-1",
        title: "1. Đặc tả Yêu cầu Hệ thống (SRS)",
        prompt: "Hãy phân tích ý tưởng dự án ban đầu. Liệt kê các chức năng cốt lõi (Core Features), chân dung người dùng (User Personas) và thiết kế sơ đồ luồng người dùng (User Flows) một cách chi tiết.",
        status: "idle",
        result: ""
      },
      {
        id: "soft-2",
        title: "2. Thiết kế Kiến trúc & Cơ sở Dữ liệu",
        prompt: "Dựa vào đặc tả chức năng ở bước trước, hãy thiết kế kiến trúc hệ thống phù hợp (vd: Microservices, monolithic, MVC). Thiết kế chi tiết sơ đồ cơ sở dữ liệu (Database Schema, Tables, Relationships) và danh sách các API endpoints chính.",
        status: "idle",
        result: ""
      },
      {
        id: "soft-3",
        title: "3. Kế hoạch Kiểm thử & Triển khai",
        prompt: "Dựa vào thiết kế kiến trúc ở bước trước, hãy viết các kịch bản kiểm thử (Test Cases) quan trọng nhất và lập danh mục các bước triển khai (Deployment steps) lên Cloud hoặc Docker chi tiết nhất.",
        status: "idle",
        result: ""
      }
    ]
  },
  {
    id: "marketing-campaign",
    name: "📢 Chiến Dịch Truyền Thông Marketing",
    description: "Lên chiến dịch tiếp thị hoàn chỉnh từ phân tích đối thủ, định vị thông điệp cho đến viết kịch bản quảng cáo đa kênh.",
    steps: [
      {
        id: "mkt-1",
        title: "1. Nghiên cứu & Định vị Thông điệp",
        prompt: "Phân tích sản phẩm/dịch vụ ban đầu. Xác định điểm bán hàng độc nhất (USP), phân khúc khách hàng mục tiêu, thông điệp cốt lõi (Core Message) và Slogan đề xuất cho chiến dịch.",
        status: "idle",
        result: ""
      },
      {
        id: "mkt-2",
        title: "2. Ý tưởng Ý niệm Content Đa kênh",
        prompt: "Dựa trên định vị ở bước 1, hãy lập bảng phân bổ nội dung trong 30 ngày (Content Calendar) cho các kênh: Facebook/Social, Email Marketing và Blog/Website.",
        status: "idle",
        result: ""
      },
      {
        id: "mkt-3",
        title: "3. Viết Kịch bản Quảng cáo Video Ngắn",
        prompt: "Dựa trên lịch trình nội dung bước trước, hãy viết kịch bản chi tiết cho 3 video Tiktok/Reels ngắn (30-60 giây), có đầy đủ kịch tính mở đầu (Hook), nội dung thông điệp chính và CTA kích thích mua hàng.",
        status: "idle",
        result: ""
      }
    ]
  }
];
