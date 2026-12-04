import { DeveloperPortal } from "@/components/DeveloperPortal";

export default function DeveloperPage() {
  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col">
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-8">
        <DeveloperPortal />
      </main>

      <footer className="no-print border-t border-gray-800 mt-16">
        <div className="max-w-6xl mx-auto px-4 py-6 text-center text-xs text-gray-600">
          <p>CarbonChain · Đề tài NCKH Sinh viên · Trường Đại học Điện Lực 2026-2027</p>
          <p className="mt-1">
            GVHD: TS. Nguyễn Thị Hồng Khánh · Nhóm: Đặng Xuân Huy, Ngô Văn Thắng, Nguyễn Hoàng Đức, Nguyễn Bảo Phi
          </p>
        </div>
      </footer>
    </div>
  );
}
