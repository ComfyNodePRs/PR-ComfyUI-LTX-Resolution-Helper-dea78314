import { app } from "../../../scripts/app.js";

const ASPECT_RATIO_PRESETS = {
    "1:1": [1, 1],
    "16:9": [16, 9],
    "9:16": [9, 16],
    "4:3": [4, 3],
    "3:4": [3, 4],
    "3:2": [3, 2],
    "2:3": [2, 3],
    "21:9": [21, 9],
    "9:21": [9, 21],
    "5:4": [5, 4],
    "4:5": [4, 5],
};

function gcd(a, b) {
    let x = Math.max(1, Math.trunc(a));
    let y = Math.max(1, Math.trunc(b));
    while (y !== 0) {
        const temp = y;
        y = x % y;
        x = temp;
    }
    return x;
}

function normalizeRatio(width, height) {
    const safeWidth = Math.max(1, Math.trunc(width));
    const safeHeight = Math.max(1, Math.trunc(height));
    const divisor = gcd(safeWidth, safeHeight);
    return [safeWidth / divisor, safeHeight / divisor];
}

function roundToMultiple(value, multiple) {
    const safeMultiple = Math.max(1, Math.trunc(multiple));
    return Math.max(safeMultiple, Math.round(value / safeMultiple) * safeMultiple);
}

function calculateExactResolution(ratioWidth, ratioHeight, multiple, sizeStep) {
    const safeMultiple = Math.max(1, Math.trunc(multiple));
    const safeStep = Math.max(1, Math.trunc(sizeStep));
    const baseWidth = safeMultiple * ratioWidth * safeStep;
    const baseHeight = safeMultiple * ratioHeight * safeStep;

    return {
        baseWidth,
        baseHeight,
        upscale2xWidth: baseWidth * 2,
        upscale2xHeight: baseHeight * 2,
        upscale4xWidth: baseWidth * 4,
        upscale4xHeight: baseHeight * 4,
    };
}

function calculateApproxResolution(ratioWidth, ratioHeight, multiple, sizeStep) {
    const safeMultiple = Math.max(1, Math.trunc(multiple));
    const safeStep = Math.max(1, Math.trunc(sizeStep));
    const baseSide = safeMultiple * safeStep;

    let baseWidth = baseSide;
    let baseHeight = baseSide;

    if (ratioWidth > ratioHeight) {
        baseHeight = roundToMultiple((baseWidth * ratioHeight) / ratioWidth, safeMultiple);
    } else if (ratioHeight > ratioWidth) {
        baseWidth = roundToMultiple((baseHeight * ratioWidth) / ratioHeight, safeMultiple);
    }

    return {
        baseWidth,
        baseHeight,
        upscale2xWidth: baseWidth * 2,
        upscale2xHeight: baseHeight * 2,
        upscale4xWidth: baseWidth * 4,
        upscale4xHeight: baseHeight * 4,
    };
}

function getWidgetValue(node, widgetName, fallback) {
    const widget = node.widgets?.find((entry) => entry.name === widgetName);
    return widget ? widget.value : fallback;
}

function buildPreview(node) {
    const aspectRatio = getWidgetValue(node, "aspect_ratio", "1:1");
    const ratioMode = getWidgetValue(node, "ratio_mode", "Exact Ratio");
    const customRatioWidth = getWidgetValue(node, "custom_ratio_width", 16);
    const customRatioHeight = getWidgetValue(node, "custom_ratio_height", 9);
    const multiple = getWidgetValue(node, "multiple", 32);
    const sizeStep = getWidgetValue(node, "size_step", 10);

    const ratio = aspectRatio === "Custom"
        ? normalizeRatio(customRatioWidth, customRatioHeight)
        : (ASPECT_RATIO_PRESETS[aspectRatio] || [1, 1]);

    const calculator = ratioMode === "Exact Ratio" ? calculateExactResolution : calculateApproxResolution;
    const result = calculator(ratio[0], ratio[1], multiple, sizeStep);
    return `${ratioMode}: ${result.baseWidth}x${result.baseHeight} -> ${result.upscale2xWidth}x${result.upscale2xHeight} -> ${result.upscale4xWidth}x${result.upscale4xHeight}`;
}

app.registerExtension({
    name: "ComfyUI.LTXResolutionHelper",
    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "LTXResolutionHelperNode") {
            return;
        }

        const originalOnNodeCreated = nodeType.prototype.onNodeCreated;
        const originalOnConfigure = nodeType.prototype.onConfigure;

        nodeType.prototype.onNodeCreated = function () {
            const result = originalOnNodeCreated?.apply(this, arguments);
            this.properties = this.properties || {};

            const refreshPreview = () => {
                this.properties.preview_text = buildPreview(this);
                this.setDirtyCanvas(true, true);
            };

            this._ltxRefreshPreview = refreshPreview;

            for (const widget of this.widgets || []) {
                const originalCallback = widget.callback;
                widget.callback = (...args) => {
                    const callbackResult = originalCallback?.apply(widget, args);
                    refreshPreview();
                    return callbackResult;
                };
            }

            refreshPreview();
            return result;
        };

        nodeType.prototype.onConfigure = function () {
            const result = originalOnConfigure?.apply(this, arguments);
            this._ltxRefreshPreview?.();
            return result;
        };

        const originalOnDrawForeground = nodeType.prototype.onDrawForeground;
        nodeType.prototype.onDrawForeground = function (ctx) {
            originalOnDrawForeground?.apply(this, arguments);

            if (this.flags?.collapsed) {
                return;
            }

            const previewText = this.properties?.preview_text;
            if (!previewText) {
                return;
            }

            ctx.save();
            ctx.font = "12px sans-serif";
            ctx.fillStyle = "#d7e3f4";
            ctx.textAlign = "left";
            ctx.fillText(previewText, 12, this.size[1] - 12);
            ctx.restore();
        };
    },
});
