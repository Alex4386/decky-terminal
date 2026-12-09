// Steam provides React as window.SP_REACT; imported first so it is set before any page module runs.
import * as React from "react";
import * as ReactDOM from "react-dom";

(window as any).SP_REACT = React;
(window as any).SP_REACTDOM = ReactDOM;
