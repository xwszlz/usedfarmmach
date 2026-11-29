/**
 * Yandex Metrica 埋点（.com 版）
 *
 * 为什么从 layout.tsx 抽出来：脚本 URL 内联在 layout 里时，即使 `.cn` 加了条件
 * 渲染，字符串仍会被打进服务端产物并被 build-verify 扫描命中。抽成独立模块后，
 * `SITE=cn` 构建可用 NormalModuleReplacementPlugin 整体替换为 disabled 版本，
 * 产物内物理上不存在 mc.yandex.ru。
 *
 * 主机地址来自 @/config/external-endpoints，与其它境外端点统一登记。
 */
import Script from "next/script";
import { YANDEX_METRIKA_HOST } from "@/config/external-endpoints";

const METRIKA_ID = "109732268";

export function YandexMetrika() {
  return (
    <>
      <Script id="yandex-metrika" strategy="afterInteractive">{`
        (function(m,e,t,r,i,k,a){
          m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
          m[i].l=1*new Date();
          for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
          k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
        })(window, document,'script','${YANDEX_METRIKA_HOST}/metrika/tag.js?id=${METRIKA_ID}', 'ym');

        ym(${METRIKA_ID}, 'init', {
          accurateTrackBounce:true,
          clickmap:true,
          ecommerce:"dataLayer",
          referrer: document.referrer,
          ssr:true,
          trackLinks:true,
          url: location.href,
          webvisor:true
        });
      `}</Script>
      <noscript>
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${YANDEX_METRIKA_HOST}/watch/${METRIKA_ID}`}
            style={{ position: "absolute", left: "-9999px" }}
            alt=""
          />
        </div>
      </noscript>
    </>
  );
}
