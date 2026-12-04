export default function RootTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="animate-portal-enter">{children}</div>;
}
