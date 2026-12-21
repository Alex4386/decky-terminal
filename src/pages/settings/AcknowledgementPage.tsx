import {
    Focusable,
  } from "@decky/ui";
  import { FC } from "react";
  
  
  const AcknowledgementPage: FC = () => {
    return (
        <Focusable style={{marginTop: '1rem'}}>
            <div>DeckyTerminal was made possible by following Opensource projects:</div>
            <ul>
                <li><b>Websockets</b>: a Python Websocket Server (BSD-3 Clause License)</li>
                <li><b>Xterm.js</b>: a xterm compliant web terminal (MIT License)</li>
            </ul>
            <div>&nbsp;</div>
            <div>The source code of this plugin is available at:</div>
            <div>https://github.com/Alex4386/decky-terminal</div>
            <div>&nbsp;</div>
            <div>DeckyTerminal is possible thanks to following contributors:</div>
            <ul>
                <li><b>Alex4386</b>: Maintainer</li>
                <li><b>Gadgetoid</b>: Refactored Python backend</li>
                <li><b>jadaml</b>: Helped and Troubleshooted Decky V3 Migration</li>
            </ul>
        </Focusable>
    );
  };
  
  export default AcknowledgementPage;
  