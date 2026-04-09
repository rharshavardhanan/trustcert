import { NavLink, Outlet } from "react-router-dom";
import { useEffect, useState } from "react";

export function Layout() {
  const [hideHeader, setHideHeader] = useState(false);

  useEffect(() => {
    const v = localStorage.getItem("trustcert_hide_header");
    if (v === "1") setHideHeader(true);
  }, []);

  function setHidden(v: boolean) {
    setHideHeader(v);
    localStorage.setItem("trustcert_hide_header", v ? "1" : "0");
  }

  return (
    <>
      {hideHeader ? (
        <>
          <div className="header-hidden-bar" aria-hidden="true" />
          <button
            type="button"
            className="header-show-fab"
            onClick={() => setHidden(false)}
            aria-label="Show header"
          >
            Menu
          </button>
        </>
      ) : (
        <header className="top-bar">
          <div className="container top-bar-inner">
            <NavLink to="/" className="logo">
              Trust<span>Cert</span>
            </NavLink>
            <div className="top-nav-actions">
              <nav className="top-nav" aria-label="Main navigation">
                <NavLink
                  to="/onboarding"
                  className={({ isActive }) => (isActive ? "active" : "")}
                >
                  Register issuer
                </NavLink>
                <NavLink
                  to="/portal"
                  className={({ isActive }) => (isActive ? "active" : "")}
                >
                  Issuer portal
                </NavLink>
                <NavLink
                  to="/verify"
                  className={({ isActive }) => (isActive ? "active" : "")}
                >
                  Verify
                </NavLink>
                <NavLink
                  to="/mobile"
                  className={({ isActive }) => (isActive ? "active" : "")}
                >
                  Mobile webapp
                </NavLink>
              </nav>
              <button
                type="button"
                className="header-toggle"
                onClick={() => setHidden(true)}
                aria-label="Hide header"
              >
                Hide
              </button>
            </div>
          </div>
        </header>
      )}
      <Outlet />
    </>
  );
}
