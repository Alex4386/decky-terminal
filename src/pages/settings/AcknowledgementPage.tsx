import {
    Focusable,
  } from "@decky/ui";
  import { FC } from "react";
  
  
  // QR code of https://github.com/Alex4386/decky-terminal (error correction M, 2-module quiet zone)
  const SourceQR: FC = () =>
    <svg data-testid="source-qr" viewBox="0 0 33 33" width={99} height={99} shapeRendering="crispEdges" style={{ flexShrink: 0 }}>
      <path fill="#fff" d="M0 0h33v33H0z" />
      <path stroke="#000" d="M2 2.5h7m1 0h2m4 0h1m1 0h2m1 0h2m1 0h7M2 3.5h1m5 0h1m1 0h1m2 0h4m1 0h2m4 0h1m5 0h1M2 4.5h1m1 0h3m1 0h1m2 0h5m5 0h2m1 0h1m1 0h3m1 0h1M2 5.5h1m1 0h3m1 0h1m1 0h3m2 0h3m1 0h2m3 0h1m1 0h3m1 0h1M2 6.5h1m1 0h3m1 0h1m3 0h1m1 0h8m2 0h1m1 0h3m1 0h1M2 7.5h1m5 0h1m2 0h1m2 0h3m1 0h1m1 0h2m2 0h1m5 0h1M2 8.5h7m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h7M10 9.5h3m1 0h1m3 0h2M2 10.5h1m1 0h2m1 0h3m1 0h3m2 0h1m2 0h1m4 0h1m2 0h1m1 0h2M2 11.5h1m1 0h1m4 0h3m1 0h3m2 0h1m2 0h2m1 0h3m3 0h1M4 12.5h1m1 0h4m1 0h1m1 0h1m2 0h1m1 0h1m4 0h1m1 0h1m2 0h2M2 13.5h2m6 0h1m3 0h3m3 0h2m1 0h2m1 0h1m3 0h1M2 14.5h1m1 0h2m2 0h3m1 0h1m1 0h3m2 0h2m6 0h2M2 15.5h3m4 0h2m1 0h1m1 0h4m2 0h1m3 0h1m3 0h3M3 16.5h6m4 0h1m2 0h1m4 0h2m1 0h1m3 0h3M4 17.5h2m1 0h1m4 0h3m2 0h1m2 0h7m2 0h1M2 18.5h2m3 0h2m1 0h1m4 0h1m1 0h2m2 0h2m3 0h2m1 0h1M5 19.5h1m3 0h1m2 0h4m1 0h1m2 0h1m4 0h1m1 0h3M2 20.5h1m1 0h2m2 0h1m1 0h1m1 0h3m2 0h3m2 0h1m1 0h3m1 0h1M5 21.5h1m1 0h1m2 0h1m3 0h1m2 0h1m1 0h1m4 0h3m1 0h1M3 22.5h2m1 0h3m1 0h2m1 0h1m2 0h4m2 0h7M10 23.5h1m4 0h1m2 0h3m1 0h1m3 0h5M2 24.5h7m1 0h2m2 0h1m3 0h1m1 0h3m1 0h1m1 0h2m1 0h1M2 25.5h1m5 0h1m1 0h2m1 0h1m1 0h1m1 0h2m1 0h1m1 0h1m3 0h2M2 26.5h1m1 0h3m1 0h1m2 0h1m5 0h1m1 0h1m2 0h5m1 0h3M2 27.5h1m1 0h3m1 0h1m1 0h1m1 0h3m1 0h4m1 0h1m1 0h1m1 0h3m2 0h1M2 28.5h1m1 0h3m1 0h1m1 0h1m1 0h5m3 0h1m1 0h1m2 0h1m2 0h1m1 0h1M2 29.5h1m5 0h1m2 0h5m1 0h2m1 0h1m1 0h2m1 0h1m1 0h1m1 0h1M2 30.5h7m1 0h3m1 0h1m1 0h1m3 0h5m4 0h1" />
    </svg>;

  const AcknowledgementPage: FC = () => {
    return (
        <Focusable style={{marginTop: '1rem'}}>
            <style>{` p { margin: 0; } `}</style>
            <p>DeckyTerminal was made possible by following Opensource projects:</p>
            <ul>
                <li><b>Websockets</b>: a Python Websocket Server (BSD-3 Clause License)</li>
                <li><b>Xterm.js</b>: a xterm compliant web terminal (MIT License)</li>
            </ul>
            <p>&nbsp;</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div>
                    <p>The source code of this plugin is available at:</p>
                    <p>https://github.com/Alex4386/decky-terminal</p>
                </div>
                <SourceQR />
            </div>
            <p>&nbsp;</p>
            <p>DeckyTerminal is possible thanks to following contributors:</p>
            <ul>
                <li><b>Alex4386</b>: Maintainer</li>
                <li><b>Gadgetoid</b>: Refactored Python backend</li>
                <li><b>jadaml</b>: Helped and Troubleshooted Decky V3 Migration</li>
            </ul>
        </Focusable>
    );
  };
  
  export default AcknowledgementPage;
  