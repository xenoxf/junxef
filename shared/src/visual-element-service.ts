import { VisualElementSpec } from "./visual-elements.js";

/** Service que provee elementos visuales pre-diseñados de calidad asegurada.
 *  Como WIX o CANVA: el agente selecciona un elemento bonito y lo configura,
 *  no lo crea desde cero con coordenadas sueltas.
 *  Los agentes pueden conectar elementos, crear líneas, diagramas, etc.
 */
export class VisualElementService {

  /** Obtiene un elemento atómico pre-diseñado */
  static getAtomicElement(element: "hydrogen" | "helium" | "lithium" | "oxygen" | "carbon"): VisualElementSpec {
    const baseConfigs: Record<string, VisualElementSpec> = {
      hydrogen: {
        elementType: "atomic-nucleus",
        config: { element: "H" },
        position: { x: 0, y: 0 }
      },
      helium: {
        elementType: "atomic-nucleus",
        config: { element: "He" },
        position: { x: 0, y: 0 }
      },
      lithium: {
        elementType: "planetary-model",
        config: { electrons: 3, electronRadius: 6 },
        position: { x: 0, y: 0 }
      },
      oxygen: {
        elementType: "planetary-model",
        config: { electrons: 8, electronRadius: 8 },
        position: { x: 0, y: 0 }
      },
      carbon: {
        elementType: "planetary-model",
        config: { electrons: 6, electronRadius: 7 },
        position: { x: 0, y: 0 }
      },
    };
    return baseConfigs[element] || this.getGenericAtom("H");
  }

  /** Elemento genérico de átomo */
  static getGenericAtom(element: string = "H"): VisualElementSpec {
    return {
      elementType: "atomic-nucleus",
      config: { element },
      position: { x: 0, y: 0 }
    };
  }

  /** Modelo planetario con electrones */
  static getPlanetaryModel(electrons: number, electronRadius: number = 8): VisualElementSpec {
    return {
      elementType: "planetary-model",
      config: { electrons, electronRadius },
      position: { x: 0, y: 0 }
    };
  }

  /** ============ NUEVOS 30+ ELEMENTOS PARA AGENTES ============ */

  /** Línea recta conectando dos puntos */
  static getStraightLine(
    start: { x: number; y: number },
    end: { x: number; y: number },
    color?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "straight-line",
      config: { start, end, color: color ?? "#3b82f6", strokeWidth: strokeWidth ?? 2 },
      position: { x: start.x, y: start.y }
    };
  };

  /** Línea curva pasando por puntos */
  static getCurvedLine(
    points: { x: number; y: number }[],
    color?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    let firstPoint: { x: number; y: number } = { x: 0, y: 0 };
    if (points.length > 0) {
      firstPoint = points[0]!;
    }
    return {
      elementType: "curved-line",
      config: { points, color: color ?? "#3b82f6", strokeWidth: strokeWidth ?? 2 },
      position: firstPoint
    };
  };

  /** Conector de flecha entre dos elementos */
  static getArrowConnector(
    from: { x: number; y: number },
    to: { x: number; y: number },
    label?: string,
    color?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "arrow-connector",
      config: { from, to, label: label ?? "", color: color ?? "#3b82f6", strokeWidth: strokeWidth ?? 2 },
      position: { x: from.x, y: from.y }
    };
  };

  /** Línea ortogonal (solo horizontales y verticales) */
  static getOrthogonalLine(
    start: { x: number; y: number },
    end: { x: number; y: number },
    color?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "orthogonal-line",
      config: { start, end, color: color ?? "#3b82f6", strokeWidth: strokeWidth ?? 2 },
      position: { x: start.x, y: start.y }
    };
  };

  /** Flecha curva */
  static getCurvedArrow(
    from: { x: number; y: number },
    to: { x: number; y: number },
    label?: string,
    color?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "curved-arrow",
      config: { from, to, label: label ?? "", color: color ?? "#3b82f6", strokeWidth: strokeWidth ?? 2 },
      position: { x: from.x, y: from.y }
    };
  };

  /** Círculo básico */
  static getCircle(
    center: { x: number; y: number },
    radius: number,
    fill?: string,
    stroke?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "circle",
      config: { center, radius, fill: fill ?? "#3b82f6", stroke: stroke ?? "transparent", strokeWidth: strokeWidth ?? 2 },
      position: { x: center.x, y: center.y }
    };
  };

  /** Rectángulo con esquinas redondeadas */
  static getRoundedRectangle(
    center: { x: number; y: number },
    width: number,
    height: number,
    radius?: number,
    fill?: string,
    stroke?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "rounded-rectangle",
      config: { center, width, height, radius: radius ?? 8, fill: fill ?? "#ffffff", stroke: stroke ?? "#3b82f6", strokeWidth: strokeWidth ?? 2 },
      position: { x: center.x, y: center.y }
    };
  };

  /** Flecha simple */
  static getArrow(
    from: { x: number; y: number },
    to: { x: number; y: number },
    headSize?: number,
    color?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "arrow",
      config: { from, to, headSize: headSize ?? 10, color: color ?? "#3b82f6", strokeWidth: strokeWidth ?? 2 },
      position: { x: from.x, y: from.y }
    };
  };

  /** Romboide/diamante */
  static getDiamond(
    center: { x: number; y: number },
    width: number,
    height: number,
    fill?: string,
    stroke?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "diamond",
      config: { center, width, height, fill: fill ?? "#3b82f6", stroke: stroke ?? "transparent", strokeWidth: strokeWidth ?? 2 },
      position: { x: center.x, y: center.y }
    };
  };

  /** Hexágono */
  static getHexagon(
    center: { x: number; y: number },
    radius: number,
    fill?: string,
    stroke?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "hexagon",
      config: { center, radius, fill: fill ?? "#3b82f6", stroke: stroke ?? "transparent", strokeWidth: strokeWidth ?? 2 },
      position: { x: center.x, y: center.y }
    };
  };

  /** ============ ÍCONOS EDUCATIVOS ============ */

  /** Ícono de átomo */
  static getIconAtom(style: "simple" | "detailed" | "planetary" = "detailed", size: number = 48, color: string = "#3b82f6"): VisualElementSpec {
    return {
      elementType: "icon-atom",
      config: { style, size, color },
      position: { x: 0, y: 0 }
    };
  };

  /** Ícono de molécula */
  static getIconMolecule(typeName: "water" | "co2" | "oxygen" | "hydrogenPeroxide" = "water", size: number = 48, color: string = "#3b82f6"): VisualElementSpec {
    return {
      elementType: "icon-molecule",
      config: { typeName, size, color },
      position: { x: 0, y: 0 }
    };
  };

  /** Ícono de microscopio */
  static getIconMicroscope(style: "compound" | "simple" | "electron" = "compound", size: number = 48, color: string = "#3b82f6"): VisualElementSpec {
    return {
      elementType: "icon-microscope",
      config: { style, size, color },
      position: { x: 0, y: 0 }
    };
  };

  /** Ícono de matarrifas */
  static getIconFlask(content: "liquid" | "powder" | "gas" = "liquid", color: string = "#3b82f6"): VisualElementSpec {
    return {
      elementType: "icon-flask",
      config: { content, color },
      position: { x: 0, y: 0 }
    };
  };

  /** Ícono de batería */
  static getIconBattery(charge: number = 100, style: "simple" | "detailed" = "detailed", size: number = 48, color: string = "#3b82f6"): VisualElementSpec {
    return {
      elementType: "icon-battery",
      config: { charge, style, size, color },
      position: { x: 0, y: 0 }
    };
  };

  /** Ícono de globo */
  static getIconGlobe(showGrid: boolean = false, showLines: boolean = true, size: number = 48, color: string = "#3b82f6"): VisualElementSpec {
    return {
      elementType: "icon-globe",
      config: { showGrid, showLines, size, color },
      position: { x: 0, y: 0 }
    };
  };

  /** Ícono de cámara */
  static getIconCamera(lensType: "simple" | "macro" | "telephoto" = "simple", aperture: number = 2.8, size: number = 48, color: string = "#3b82f6"): VisualElementSpec {
    return {
      elementType: "icon-camera",
      config: { lensType, aperture, size, color },
      position: { x: 0, y: 0 }
    };
  };

  /** Ícono de calculadora */
  static getIconCalculator(theme: "basic" | "scientific" | "programming" = "basic", displayValue: string = "0", size: number = 48, color: string = "#3b82f6"): VisualElementSpec {
    return {
      elementType: "icon-calculator",
      config: { theme, displayValue, size, color },
      position: { x: 0, y: 0 }
    };
  };

  /** ============ DIAGRAMAS Y FLUJOS ============ */

  /** Nó de inicio de flujo */
  static getFlowchartStart(label: string = "Inicio", background: string = "#3b82f6", textColor: string = "#ffffff"): VisualElementSpec {
    return {
      elementType: "flowchart-start",
      config: { label, background, textColor },
      position: { x: 0, y: 0 }
    };
  };

  /** Nó de proceso */
  static getFlowchartProcess(label: string = "Proceso", background: string = "#1e293b", textColor: string = "#ffffff"): VisualElementSpec {
    return {
      elementType: "flowchart-process",
      config: { label, background, textColor },
      position: { x: 0, y: 0 }
    };
  };

  /** Nó de decisión */
  static getFlowchartDecision(label: string = "¿Sí?", background: string = "#f59e0b", textColor: string = "#1e293b", yesColor: string = "#3b82f6", noColor: string = "#ef4444"): VisualElementSpec {
    return {
      elementType: "flowchart-decision",
      config: { label, background, textColor, yesColor, noColor },
      position: { x: 0, y: 0 }
    };
  };

  /** Nó terminador */
  static getFlowchartTerminator(label: string = "Fin", background: string = "#ef4444", textColor: string = "#ffffff"): VisualElementSpec {
    return {
      elementType: "flowchart-terminator",
      config: { label, background, textColor },
      position: { x: 0, y: 0 }
    };
  };

  /** Flecha de flujo */
  static getFlowchartArrow(
    from: { x: number; y: number },
    to: { x: number; y: number },
    label?: string,
    arrowhead: "standard" | "open" | "closed" = "standard"
  ): VisualElementSpec {
    return {
      elementType: "flowchart-arrow",
      config: { from, to, label: label ?? "", arrowhead },
      position: { x: from.x, y: from.y }
    };
  };

  /** Nó de mapa mental */
  static getMindMapNode(label: string = "Nodo", radius: number = 40, color: string = "#3b82f6", connectionColor: string = "#64748b"): VisualElementSpec {
    return {
      elementType: "mind-map-node",
      config: { label, radius, color, connectionColor },
      position: { x: 0, y: 0 }
    };
  };

  /** Conexión de mapa mental */
  static getMindMapConnection(
    from: { x: number; y: number },
    to: { x: number; y: number },
    color?: string,
    strokeWidth?: number
  ): VisualElementSpec {
    return {
      elementType: "mind-map-connection",
      config: { from, to, color: color ?? "#64748b", strokeWidth: strokeWidth ?? 1 },
      position: { x: from.x, y: from.y }
    };
  };

  /** ============ GRÁFICOS Y DATOS ============ */

  /** Gráfico de barras */
  static getBarChart(
    data: { label: string; value: number }[] = [],
    barColor?: string,
    backgroundColor?: string
  ): VisualElementSpec {
    return {
      elementType: "bar-chart",
      config: { data: data, barColor: barColor ?? "#3b82f6", backgroundColor: backgroundColor ?? "#f8f9fa" },
      position: { x: 0, y: 0 }
    };
  };

  /** Gráfico de pastel */
  static getPieChart(
    data: { label: string; value: number }[] = [],
    colors?: string[]
  ): VisualElementSpec {
    return {
      elementType: "pie-chart",
      config: { data: data, colors: colors ?? ["#3b82f6", "#f59e0b", "#ef4444", "#10b981", "#6366f1"] },
      position: { x: 0, y: 0 }
    };
  };

  /** Gráfico de dispersión */
  static getScatterPlot(
    data: { x: number; y: number }[] = [],
    pointColor?: string,
    pointSize?: number,
    showGrid?: boolean
  ): VisualElementSpec {
    return {
      elementType: "scatter-plot",
      config: { data: data, pointColor: pointColor ?? "#3b82f6", pointSize: pointSize ?? 8, showGrid: showGrid ?? true },
      position: { x: 0, y: 0 }
    };
  };

  /** Tabla */
  static getTable(
    headers: string[] = [],
    rows: string[][] = [],
    headersColor?: string,
    alternateRowColor?: string,
    fontSize?: number
  ): VisualElementSpec {
    return {
      elementType: "table",
      config: { headers: headers, rows: rows, headersColor: headersColor ?? "#3b82f6", alternateRowColor: alternateRowColor ?? "#f8f9fa", fontSize: fontSize ?? 14 },
      position: { x: 0, y: 0 }
    };
  };

  /** ============ ELEMENTOS UI ============ */

  /** Botón */
  static getButton(
    label: string = "Botón",
    primary: boolean = true,
    size: "small" | "medium" | "large" = "medium",
    color?: string,
    textColor?: string
  ): VisualElementSpec {
    return {
      elementType: "button",
      config: { label, primary, size, color: color ?? "#3b82f6", textColor: textColor ?? "#ffffff" },
      position: { x: 0, y: 0 }
    };
  };

  /** Campo de entrada */
  static getInputField(
    placeholder: string = "Texto placeholder",
    value: string = "",
    disabled: boolean = false,
    width: number = 200,
    color?: string
  ): VisualElementSpec {
    return {
      elementType: "input-field",
      config: { placeholder, value, disabled, width, color: color ?? "#3b82f6" },
      position: { x: 0, y: 0 }
    };
  };

  /** Interruptor */
  static getToggleSwitch(
    label: string = "Conmutador",
    on: boolean = false,
    trackColor?: string,
    thumbColor?: string
  ): VisualElementSpec {
    return {
      elementType: "toggle-switch",
      config: { label, on, trackColor: trackColor ?? "#3b82f6", thumbColor: thumbColor ?? "#ffffff" },
      position: { x: 0, y: 0 }
    };
  };

  /** Barra de progreso */
  static getProgressBar(
    progress: number = 50,
    width: number = 200,
    height: number = 8,
    backgroundColor?: string,
    progressColor?: string
  ): VisualElementSpec {
    return {
      elementType: "progress-bar",
      config: { progress, width, height, backgroundColor: backgroundColor ?? "#f8f9fa", progressColor: progressColor ?? "#3b82f6" },
      position: { x: 0, y: 0 }
    };
  };

  /** ============ GRUPOS Y CONECTORES ============ */

  /** Inicio de grupo */
  static getGroupStart(label: string = "Grupo", color?: string, strokeWidth?: number): VisualElementSpec {
    return {
      elementType: "group-start",
      config: { label, color: color ?? "#3b82f6", strokeWidth: strokeWidth ?? 2 },
      position: { x: 0, y: 0 }
    };
  };

  /** Fin de grupo */
  static getGroupEnd(label: string = "Fin", color?: string, strokeWidth?: number): VisualElementSpec {
    return {
      elementType: "group-end",
      config: { label, color: color ?? "#3b82f6", strokeWidth: strokeWidth ?? 2 },
      position: { x: 0, y: 0 }
    };
  };

  /** Punto de conexión */
  static getConnectorDot(
    position: { x: number; y: number },
    size?: number,
    color?: string,
    label?: string
  ): VisualElementSpec {
    return {
      elementType: "connector-dot",
      config: { position, size: size ?? 8, color: color ?? "#3b82f6", label: label ?? "" },
      position: { x: position.x, y: position.y }
    };
  };

  /** Cabeza de flecha */
  static getConnectorArrowhead(
    position: { x: number; y: number },
    size?: number,
    color?: string
  ): VisualElementSpec {
    return {
      elementType: "connector-arrowhead",
      config: { position, size: size ?? 8, color: color ?? "#3b82f6" },
      position: { x: position.x, y: position.y }
    };
  };

  /** Detección de colisiones */
  static getCollisionDetection(
    objects: { id: string; bounds: unknown }[] = [],
    mode: "static" | "dynamic" = "static"
  ): VisualElementSpec {
    return {
      elementType: "collision-detection",
      config: { objects, mode },
      position: { x: 0, y: 0 }
    };
  };

  /** ============ UTILIDAD: A SPEC PARA RENDERER ============ */

  /** Convierte un VisualElementSpec a un spec para el renderer */
  static toRendererSpec(spec: VisualElementSpec): unknown {
    const base: { elementType: string; position: VisualElementSpec["position"]; config: VisualElementSpec["config"] } = {
      elementType: spec.elementType,
      position: spec.position,
      config: spec.config,
    };

    switch (spec.elementType) {
      case "straight-line": {
        const c = spec.config as { start: { x: number; y: number }; end: { x: number; y: number }; color?: string; strokeWidth?: number };
        return {
          ...base,
          render: {
            type: "line",
            x1: c.start.x, y1: c.start.y, x2: c.end.x, y2: c.end.y,
            stroke: c.color ?? "#3b82f6", strokeWidth: c.strokeWidth ?? 2,
          },
        };
      }

      case "curved-line": {
        const c = spec.config as { points: { x: number; y: number }[]; color?: string; strokeWidth?: number; tension?: number };
        return {
          ...base,
          render: {
            type: "curve",
            points: c.points.map(p => ({ x: p.x, y: p.y })),
            stroke: c.color ?? "#3b82f6", strokeWidth: c.strokeWidth ?? 2, tension: c.tension ?? 0.5,
          },
        };
      }

      case "arrow-connector": {
        const c = spec.config as { from: { x: number; y: number }; to: { x: number; y: number }; label: string; color?: string; strokeWidth?: number; arrowhead?: number };
        return {
          ...base,
          render: {
            type: "arrow",
            x1: c.from.x, y1: c.from.y, x2: c.to.x, y2: c.to.y,
            stroke: c.color ?? "#3b82f6", strokeWidth: c.strokeWidth ?? 2, label: c.label,
            arrowhead: c.arrowhead ?? 8,
          },
        };
      }

      case "orthogonal-line": {
        const c = spec.config as { start: { x: number; y: number }; end: { x: number; y: number }; color?: string; strokeWidth?: number };
        return {
          ...base,
          render: {
            type: "line",
            x1: c.start.x, y1: c.start.y, x2: c.end.x, y2: c.end.y,
            stroke: c.color ?? "#3b82f6", strokeWidth: c.strokeWidth ?? 2,
          },
        };
      }

      case "curved-arrow": {
        const c = spec.config as { from: { x: number; y: number }; to: { x: number; y: number }; label: string; color?: string; strokeWidth?: number; arrowhead?: number };
        return {
          ...base,
          render: {
            type: "curved-arrow",
            x1: c.from.x, y1: c.from.y, x2: c.to.x, y2: c.to.y,
            stroke: c.color ?? "#3b82f6", strokeWidth: c.strokeWidth ?? 2, label: c.label ?? "", arrowhead: c.arrowhead ?? 10,
          },
        };
      }

      case "circle": {
        const c = spec.config as { center: { x: number; y: number }; radius: number; fill?: string; stroke?: string; strokeWidth?: number };
        return {
          ...base,
          render: {
            type: "circle",
            cx: c.center.x, cy: c.center.y, r: c.radius,
            fill: c.fill ?? "#3b82f6", stroke: c.stroke ?? "transparent", strokeWidth: c.strokeWidth ?? 2,
          },
        };
      }

      case "rounded-rectangle": {
        const c = spec.config as { center: { x: number; y: number }; width: number; height: number; radius?: number; fill?: string; stroke?: string; strokeWidth?: number };
        return {
          ...base,
          render: {
            type: "rounded-rect",
            x: c.center.x - c.width / 2, y: c.center.y - c.height / 2,
            width: c.width, height: c.height, r: c.radius ?? 8,
            fill: c.fill ?? "#ffffff", stroke: c.stroke ?? "#3b82f6", strokeWidth: c.strokeWidth ?? 2,
          },
        };
      }

      case "arrow": {
        const c = spec.config as { from: { x: number; y: number }; to: { x: number; y: number }; headSize?: number; color?: string; strokeWidth?: number };
        return {
          ...base,
          render: {
            type: "arrow",
            x1: c.from.x, y1: c.from.y, x2: c.to.x, y2: c.to.y,
            headSize: c.headSize ?? 10, stroke: c.color ?? "#3b82f6", strokeWidth: c.strokeWidth ?? 2,
          },
        };
      }

      case "diamond": {
        const c = spec.config as { center: { x: number; y: number }; width: number; height: number; fill?: string; stroke?: string; strokeWidth?: number };
        const r = c.width / 2;
        return {
          ...base,
          render: {
            type: "diamond",
            cx: c.center.x, cy: c.center.y,
            r, fill: c.fill ?? "#3b82f6", stroke: c.stroke ?? "transparent", strokeWidth: c.strokeWidth ?? 2,
          },
        };
      }

      case "hexagon": {
        const c = spec.config as { center: { x: number; y: number }; radius: number; fill?: string; stroke?: string; strokeWidth?: number };
        return {
          ...base,
          render: {
            type: "hexagon",
            cx: c.center.x, cy: c.center.y, r: c.radius,
            fill: c.fill ?? "#3b82f6", stroke: c.stroke ?? "transparent", strokeWidth: c.strokeWidth ?? 2,
          },
        };
      }

      case "formula-display": {
        const c = spec.config as { expression: string; position: { x: number; y: number }; fontSize?: number; color?: string };
        return {
          ...base,
          render: {
            type: "formula-display",
            expression: c.expression, x: c.position.x, y: c.position.y,
            fontSize: c.fontSize ?? 24, color: c.color ?? "#1e293b",
          },
        };
      }

      case "formula-inline": {
        const c = spec.config as { expression: string; inline?: boolean; color?: string };
        return {
          ...base,
          render: {
            type: "formula-inline", expression: c.expression, inline: c.inline ?? true, color: c.color ?? "#1e293b",
          },
        };
      }

      case "equation": {
        const c = spec.config as { left: string; right: string; operator?: string };
        return {
          ...base,
          render: {
            type: "equation", left: c.left, right: c.right, operator: c.operator ?? "=",
          },
        };
      }

      case "function-plot": {
        const c = spec.config as { expression: string; domain?: [number, number]; range?: [number, number]; lineColor?: string; lineWidth?: number; fillArea?: boolean };
        return {
          ...base,
          render: {
            type: "function-plot", expression: c.expression,
            domain: c.domain ?? [-10, 10], range: c.range ?? [-10, 10],
            lineColor: c.lineColor ?? "#3b82f6", lineWidth: c.lineWidth ?? 2, fillArea: c.fillArea ?? false,
          },
        };
      }

      case "function-sine": {
        const c = spec.config as { amplitude?: number; frequency?: number; phase?: number; verticalShift?: number; lineColor?: string };
        return {
          ...base,
          render: {
            type: "function-sine", amplitude: c.amplitude ?? 1, frequency: c.frequency ?? 1, phase: c.phase ?? 0, verticalShift: c.verticalShift ?? 0,
            lineColor: c.lineColor ?? "#3b82f6",
          },
        };
      }

      case "function-parabola": {
        const c = spec.config as { vertex: { x: number; y: number }; focus: { x: number; y: number }; directrix: { x: number; y: number }; lineColor?: string };
        return {
          ...base,
          render: {
            type: "function-parabola", vertex: c.vertex, focus: c.focus, directrix: c.directrix,
            lineColor: c.lineColor ?? "#3b82f6",
          },
        };
      }

      case "icon-atom": {
        const c = spec.config as { style?: "simple" | "detailed" | "planetary"; size?: number; color?: string };
        const sizeVal = c.size ?? 48;
        const svgMap: Record<string, string> = {
          simple: `<circle cx="${sizeVal}cy="${sizeVal}r="${sizeVal}fill="${c.color}"/><text x="${sizeVal}"y="${sizeVal + 14}"font-family="sans-serif"font-size="10"fill="#64748b">Atom</text>`,
          detailed: `<circle cx="${sizeVal}cy="${sizeVal}r="${sizeVal}fill="${c.color}"/><circle cx="${sizeVal}cy="${sizeVal}r="${sizeVal / 2}fill="white"/><text x="${sizeVal}"y="${sizeVal + 14}"font-family="sans-serif"font-size="10"fill="#64748b">Atom</text>`,
          planetary: `<g fill="${c.color}"><circle cx="${sizeVal}cy="${sizeVal}r="${sizeVal / 3}"/><circle cx="${sizeVal}cy="${sizeVal}r="${sizeVal / 3}"fill="white"/><text x="${sizeVal}"y="${sizeVal + 14}"font-family="sans-serif"font-size="10"fill="#64748b">Atom</text></g>`,
        };
        return {
          ...base,
          render: {
            type: "functional-icon", name: "atom", svgMarkup: svgMap[c.style ?? "detailed"] ?? svgMap.detailed,
          },
        };
      }

      case "icon-molecule": {
        const c = spec.config as { typeName?: "water" | "co2" | "oxygen" | "hydrogenPeroxide"; size?: number; color?: string };
        const svgs: Record<string, string> = {
          water: `<g fill="${c.color}"><circle cx="8"cy="8"r="8"/><circle cx="24"cy="8"r="8"/><circle cx="40"cy="8"r="8"/><line cx="8"cy="8"cx="24"cy="8"stroke="#64748b"stroke-width="1.5"/><line cx="24"cy="8"cx="40"cy="8"stroke="#64748b"stroke-width="1.5"/><line cx="40"cy="8"cx="56"cy="8"stroke="#64748b"stroke-width="1.5"/></g>`,
          co2: `<g fill="${c.color}"><circle cx="8"cy="8"r="8"/><circle cx="24"cy="8"r="8"/><circle cx="40"cy="8"r="8"/><line cx="8"cy="8"cx="24"cy="8"stroke="#64748b"stroke-width="1.5"/><line cx="24"cy="8"cx="40"cy="8"stroke="#64748b"stroke-width="1.5"/><line cx="40"cy="8"cx="56"cy="8"stroke="#64748b"stroke-width="1.5"/></g>`,
          oxygen: `<g fill="${c.color}"><circle cx="12"cy="12"r="12"/><circle cx="36"cy="12"r="12"/></g>`,
          hydrogenPeroxide: `<g fill="${c.color}"><circle cx="8"cy="8"r="8"/><circle cx="24"cy="8"r="8"/><circle cx="40"cy="8"r="8"/><circle cx="56"cy="8"r="8"/><line cx="8"cy="8"cx="24"cy="8"stroke="#64748b"stroke-width="1.5"/><line cx="24"cy="8"cx="40"cy="8"stroke="#64748b"stroke-width="1.5"/><line cx="40"cy="8"cx="56"cy="8"stroke="#64748b"stroke-width="1.5"/></g>`,
        };
        return {
          ...base,
          render: {
            type: "functional-icon", name: "molecule", svgMarkup: svgs[c.typeName ?? "water"] ?? svgs.water,
          },
        };
      }

      case "icon-microscope": {
        const c = spec.config as { style?: "compound" | "simple" | "electron"; size?: number; color?: string };
        return {
          ...base,
          render: {
            type: "functional-icon", name: "microscope", svgMarkup: `<g fill="${c.color}"><circle cx="12"cy="12"r="12"/><rect x="8"y="4"width="16"height="8"/><line cx="12"cy="4"cx="12"cy="12"stroke="#64748b"stroke-width="1.5"/><line cx="4"cy="12"cx="20"cy="12"stroke="#64748b"stroke-width="1.5"/></g>`,
          },
        };
      }

      case "icon-flask": {
        const c = spec.config as { content?: "liquid" | "powder" | "gas"; color?: string; liquidLevel?: number };
        return {
          ...base,
          render: {
            type: "functional-icon", name: "flask", svgMarkup: `<g fill="${c.color ?? "#3b82f6"}"><circle cx="24" cy="24" r="24"/><rect x="16" y="12" width="16" height="12"/><rect x="16" y="24" width="4" height="${(c.liquidLevel ?? 0.8) * 12}" fill="${c.color ?? "#3b82f6"}"/></g>`,
          },
        };
      }

      case "icon-battery": {
        const c = spec.config as { charge?: number; style?: "simple" | "detailed"; size?: number; color?: string };
        return {
          ...base,
          render: {
            type: "functional-icon", name: "battery", svgMarkup: `<g fill="${c.color ?? "#3b82f6"}"><rect x="4" y="12" width="16" height="12"/><rect x="20" y="12" width="${(c.charge ?? 100) / 5}" height="12"/><line x1="4" y1="18" x2="24" y2="18"/><line x1="20" y1="18" x2="24" y2="18"/></g>`,
          },
        };
      }

      case "icon-globe": {
        const c = spec.config as { showGrid?: boolean; showLines?: boolean; size?: number; color?: string };
        const sizeVal = c.size ?? 24;
        return {
          ...base,
          render: {
            type: "functional-icon", name: "globe", svgMarkup: `<g fill="${c.color ?? "#3b82f6"}"><circle cx="${sizeVal}cy="${sizeVal}r="${sizeVal / 2}"/><g fill="${c.color ?? "#3b82f6"}">${c.showGrid ?? false ? `<circle cx="${sizeVal}cy="${sizeVal}"r="${sizeVal / 4}"` : ""}${c.showLines ?? true ? `<line x1="0"y1="0"x2="${sizeVal * 2}"y2="${sizeVal * 2}"stroke="${c.color ?? "#64748b"}"/>` : ""}</g>`,
          },
        };
      }

      case "icon-camera": {
        const c = spec.config as { lensType?: "simple" | "macro" | "telephoto"; aperture?: number; size?: number; color?: string };
        const sizeVal = c.size ?? 24;
        return {
          ...base,
          render: {
            type: "functional-icon", name: "camera", svgMarkup: `<g fill="${c.color ?? "#3b82f6"}"><circle cx="${sizeVal}cy="${sizeVal}r="${sizeVal / 3}"/><rect x="${c.lensType === "macro" ? 8 : 4}y="4"width="${c.lensType === "macro" ? 16 : 8}"height="8"/><line cx="4"y1="4"x2="${c.size}cy1="4"x2="${c.size}cy2="4"stroke="${c.color ?? "#64748b"}"/></g>`,
          },
        };
      }

      case "icon-calculator": {
        const c = spec.config as { theme?: "basic" | "scientific" | "programming"; displayValue?: string; size?: number; color?: string };
        return {
          ...base,
          render: {
            type: "functional-icon", name: "calculator", svgMarkup: `<g fill="${c.color ?? "#3b82f6"}"><rect x="4"y="4"width="44"height="20"/><rect x="4"y="26"width="44"height="20"/><line x1="4"y1="12"x2="48"y2="12"/><line x1="4"y1="38"x2="48"y2="38"/></g>`,
          },
        };
      }

      case "flowchart-start": {
        const c = spec.config as { label: string; background: string; textColor: string };
        return {
          ...base,
          render: {
            type: "flowchart-start", label: c.label, background: c.background, textColor: c.textColor,
          },
        };
      }

      case "flowchart-process": {
        const c = spec.config as { label: string; background: string; textColor: string };
        return {
          ...base,
          render: {
            type: "flowchart-process", label: c.label, background: c.background, textColor: c.textColor,
          },
        };
      }

      case "flowchart-decision": {
        const c = spec.config as { label: string; background: string; textColor: string; yesColor?: string; noColor?: string };
        return {
          ...base,
          render: {
            type: "flowchart-decision", label: c.label, background: c.background, textColor: c.textColor, yesColor: c.yesColor ?? "#3b82f6", noColor: c.noColor ?? "#ef4444",
          },
        };
      }

      case "flowchart-terminator": {
        const c = spec.config as { label: string; background: string; textColor: string };
        return {
          ...base,
          render: {
            type: "flowchart-terminator", label: c.label, background: c.background, textColor: c.textColor,
          },
        };
      }

      case "flowchart-arrow": {
        const c = spec.config as { from: { x: number; y: number }; to: { x: number; y: number }; label?: string; arrowhead?: "standard" | "open" | "closed" };
        return {
          ...base,
          render: {
            type: "flowchart-arrow", x1: c.from.x, y1: c.from.y, x2: c.to.x, y2: c.to.y, label: c.label ?? "", arrowhead: c.arrowhead ?? "standard",
          },
        };
      }

      case "mind-map-node": {
        const c = spec.config as { label: string; radius?: number; color?: string; connectionColor?: string };
        return {
          ...base,
          render: {
            type: "mind-map-node", label: c.label, radius: c.radius ?? 40, color: c.color ?? "#3b82f6", connectionColor: c.connectionColor ?? "#64748b",
          },
        };
      }

      case "mind-map-connection": {
        const c = spec.config as { from: { x: number; y: number }; to: { x: number; y: number }; color?: string; strokeWidth?: number };
        return {
          ...base,
          render: {
            type: "mind-map-connection", x1: c.from.x, y1: c.from.y, x2: c.to.x, y2: c.to.y,
            color: c.color ?? "#64748b", strokeWidth: c.strokeWidth ?? 1,
          },
        };
      }

      case "bar-chart": {
        const c = spec.config as { data?: { label: string; value: number }[]; barColor?: string; backgroundColor?: string };
        return {
          ...base,
          render: {
            type: "bar-chart", data: c.data ?? [], barColor: c.barColor ?? "#3b82f6", backgroundColor: c.backgroundColor ?? "#f8f9fa",
          },
        };
      }

      case "pie-chart": {
        const c = spec.config as { data?: { label: string; value: number }[]; colors?: string[] };
        return {
          ...base,
          render: {
            type: "pie-chart", data: c.data ?? [], colors: c.colors ?? ["#3b82f6", "#f59e0b", "#ef4444", "#10b981", "#6366f1"],
          },
        };
      }

      case "scatter-plot": {
        const c = spec.config as { data?: { x: number; y: number }[]; pointColor?: string; pointSize?: number; showGrid?: boolean };
        return {
          ...base,
          render: {
            type: "scatter-plot", data: c.data ?? [], pointColor: c.pointColor ?? "#3b82f6", pointSize: c.pointSize ?? 8, showGrid: c.showGrid ?? true,
          },
        };
      }

      case "table": {
        const c = spec.config as { headers?: string[]; rows?: string[][]; headersColor?: string; alternateRowColor?: string; fontSize?: number };
        return {
          ...base,
          render: {
            type: "table", headers: c.headers ?? [], rows: c.rows ?? [], headersColor: c.headersColor ?? "#3b82f6", alternateRowColor: c.alternateRowColor ?? "#f8f9fa", fontSize: c.fontSize ?? 14,
          },
        };
      }

      case "button": {
        const c = spec.config as { label?: string; primary?: boolean; size?: "small" | "medium" | "large"; color?: string; textColor?: string };
        return {
          ...base,
          render: {
            type: "button", label: c.label ?? "Botón", primary: c.primary ?? true, size: c.size ?? "medium", color: c.color ?? "#3b82f6", textColor: c.textColor ?? "#ffffff",
          },
        };
      }

      case "input-field": {
        const c = spec.config as { placeholder?: string; value?: string; disabled?: boolean; width?: number; color?: string };
        return {
          ...base,
          render: {
            type: "input-field", placeholder: c.placeholder ?? "Texto placeholder", value: c.value ?? "", disabled: c.disabled ?? false, width: c.width ?? 200, color: c.color ?? "#3b82f6",
          },
        };
      }

      case "toggle-switch": {
        const c = spec.config as { label?: string; on?: boolean; trackColor?: string; thumbColor?: string };
        return {
          ...base,
          render: {
            type: "toggle-switch", label: c.label ?? "Conmutador", on: c.on ?? false, trackColor: c.trackColor ?? "#3b82f6", thumbColor: c.thumbColor ?? "#ffffff",
          },
        };
      }

      case "progress-bar": {
        const c = spec.config as { progress?: number; width?: number; height?: number; backgroundColor?: string; progressColor?: string };
        return {
          ...base,
          render: {
            type: "progress-bar", progress: c.progress ?? 50, width: c.width ?? 200, height: c.height ?? 8, backgroundColor: c.backgroundColor ?? "#f8f9fa", progressColor: c.progressColor ?? "#3b82f6",
          },
        };
      }

      case "group-start": {
        const c = spec.config as { label?: string; color?: string; strokeWidth?: number };
        return {
          ...base,
          render: {
            type: "group-start", label: c.label ?? "Grupo", color: c.color ?? "#3b82f6", strokeWidth: c.strokeWidth ?? 2,
          },
        };
      }

      case "group-end": {
        const c = spec.config as { label?: string; color?: string; strokeWidth?: number };
        return {
          ...base,
          render: {
            type: "group-end", label: c.label ?? "Fin", color: c.color ?? "#3b82f6", strokeWidth: c.strokeWidth ?? 2,
          },
        };
      }

      case "connector-dot": {
        const c = spec.config as { position: { x: number; y: number }; size?: number; color?: string; label?: string };
        return {
          ...base,
          render: {
            type: "connector-dot", x: c.position.x, y: c.position.y, size: c.size ?? 8, color: c.color ?? "#3b82f6", label: c.label ?? "",
          },
        };
      }

      case "connector-arrowhead": {
        const c = spec.config as { position: { x: number; y: number }; size?: number; color?: string };
        return {
          ...base,
          render: {
            type: "connector-arrowhead", x: c.position.x, y: c.position.y, size: c.size ?? 8, color: c.color ?? "#3b82f6",
          },
        };
      }

      case "collision-detection": {
        const c = spec.config as { objects?: { id: string; bounds: unknown }[]; mode?: "static" | "dynamic" };
        return {
          ...base,
          render: {
            type: "collision-detection", objects: c.objects ?? [], mode: c.mode ?? "static",
          },
        };
      }

      default:
        return base;
    }
  }
}
