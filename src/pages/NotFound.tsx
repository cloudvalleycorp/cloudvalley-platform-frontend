import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { AuthShell, AuthTitle } from "@/components/brand/AuthShell";
import { BrandHeader } from "@/components/brand/BrandHeader";
import { Button } from "@/components/ds";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <AuthShell>
      <BrandHeader />
      <AuthTitle title="Página no encontrada" subtitle="El enlace puede estar roto o la página ya no existe." />
      <Button asChild variant="primary" size="lg" className="w-full">
        <Link to="/">Volver al inicio</Link>
      </Button>
    </AuthShell>
  );
};

export default NotFound;
