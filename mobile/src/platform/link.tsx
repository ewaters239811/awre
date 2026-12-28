import { forwardRef, type AnchorHTMLAttributes } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  replace?: boolean;
  prefetch?: boolean;
};

const Link = forwardRef<HTMLAnchorElement, Props>(({ href, replace, prefetch: _prefetch, onClick, ...props }, ref) => {
  if (href.startsWith("/") && !href.startsWith("//"))
    return <RouterLink ref={ref} to={href} replace={replace} onClick={onClick} {...props} />;
  return <a ref={ref} href={href} {...props} onClick={(event) => {
    onClick?.(event);
    if (!event.defaultPrevented && Capacitor.isNativePlatform() && /^https:\/\//i.test(href)) {
      event.preventDefault();
      void Browser.open({ url: href });
    }
  }} />;
});
Link.displayName = "MobileLink";
export default Link;
