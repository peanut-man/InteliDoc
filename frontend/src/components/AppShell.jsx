import { NavLink, Outlet } from "react-router-dom";

const navItems = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/upload", label: "Upload" },
  { to: "/documents", label: "Documents" }
];

function AppShell() {
  return (
    <div className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-8 sm:py-8">
      <header className="mb-6 rounded-2xl border border-white/70 bg-white/75 p-5 shadow-panel backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-xs uppercase tracking-[0.24em] text-tide/80">InteliDoc Studio</p>
            <h1 className="font-display text-2xl text-ink sm:text-3xl">Invoice Intelligence Workspace</h1>
          </div>
          <nav className="flex flex-wrap gap-2">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `rounded-xl px-4 py-2 text-sm font-semibold transition ${
                    isActive
                      ? "bg-ink text-white shadow"
                      : "bg-white text-ink hover:bg-mist"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="pb-6">
        <Outlet />
      </main>
    </div>
  );
}

export default AppShell;