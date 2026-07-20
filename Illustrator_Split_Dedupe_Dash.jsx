#target illustrator

/*
 * Illustrator Split / Dedupe / Dash v1.0.0
 * Break selected paths into line segments, deduplicate collinear overlaps,
 * and render only overlapped intervals as dashed strokes.
 *
 * Copyright (c) 2026 MooTop
 * https://mootop.top
 * Released under the MIT License.
 */

(function () {
    var VERSION = "1.0.0";
    var PT_PER_MM = 72 / 25.4;
    var EPS = 0.0001;
    var styleSerial = 0;

    function point(x, y) { return { x: x, y: y }; }
    function sub(a, b) { return point(a.x - b.x, a.y - b.y); }
    function add(a, b) { return point(a.x + b.x, a.y + b.y); }
    function mul(a, n) { return point(a.x * n, a.y * n); }
    function dot(a, b) { return a.x * b.x + a.y * b.y; }
    function cross(a, b) { return a.x * b.y - a.y * b.x; }
    function lengthOf(a) { return Math.sqrt(dot(a, a)); }
    function distance(a, b) { return lengthOf(sub(a, b)); }
    function fromArray(a) { return point(a[0], a[1]); }
    function abs(n) { return n < 0 ? -n : n; }

    function normalize(v) {
        var len = lengthOf(v);
        return len > EPS ? point(v.x / len, v.y / len) : point(0, 0);
    }

    function canonicalUnit(a, b) {
        var u = normalize(sub(b, a));
        if (u.x < -EPS || (abs(u.x) <= EPS && u.y < 0)) {
            u.x = -u.x;
            u.y = -u.y;
        }
        return u;
    }

    function cloneArray(values) {
        var result = [];
        var i;
        if (!values) { return result; }
        for (i = 0; i < values.length; i++) { result.push(values[i]); }
        return result;
    }

    function cloneColor(color) {
        var copy;
        try {
            if (color.typename === "RGBColor") {
                copy = new RGBColor();
                copy.red = color.red; copy.green = color.green; copy.blue = color.blue;
                return copy;
            }
            if (color.typename === "CMYKColor") {
                copy = new CMYKColor();
                copy.cyan = color.cyan; copy.magenta = color.magenta;
                copy.yellow = color.yellow; copy.black = color.black;
                return copy;
            }
            if (color.typename === "GrayColor") {
                copy = new GrayColor(); copy.gray = color.gray; return copy;
            }
            if (color.typename === "LabColor") {
                copy = new LabColor();
                copy.l = color.l; copy.a = color.a; copy.b = color.b;
                return copy;
            }
            if (color.typename === "SpotColor") {
                copy = new SpotColor(); copy.spot = color.spot; copy.tint = color.tint;
                return copy;
            }
        } catch (ignore) {}
        return color;
    }

    function defaultBlack() {
        var color = new RGBColor();
        color.red = 0; color.green = 0; color.blue = 0;
        return color;
    }

    function styleFromPath(path) {
        var style = {
            id: ++styleSerial,
            width: 0.25 * PT_PER_MM,
            color: defaultBlack(),
            opacity: 100,
            dashes: [],
            dashOffset: 0,
            cap: null,
            join: null,
            miterLimit: 4
        };
        try {
            if (path.stroked) {
                style.width = path.strokeWidth > EPS ? path.strokeWidth : style.width;
                style.color = cloneColor(path.strokeColor);
                style.opacity = path.opacity;
                style.dashes = cloneArray(path.strokeDashes);
                style.dashOffset = path.strokeDashOffset;
                style.cap = path.strokeCap;
                style.join = path.strokeJoin;
                style.miterLimit = path.strokeMiterLimit;
            }
        } catch (ignore) {}
        return style;
    }

    function pointLineDistance(p, a, b) {
        var ab = sub(b, a);
        var len = lengthOf(ab);
        if (len <= EPS) { return distance(p, a); }
        return abs(cross(sub(p, a), ab)) / len;
    }

    function cubicFlatness(p0, p1, p2, p3) {
        var d1 = pointLineDistance(p1, p0, p3);
        var d2 = pointLineDistance(p2, p0, p3);
        return d1 > d2 ? d1 : d2;
    }

    function flattenCubic(p0, p1, p2, p3, tolerance, output, depth) {
        var p01, p12, p23, p012, p123, p0123;
        if (depth >= 12 || cubicFlatness(p0, p1, p2, p3) <= tolerance) {
            output.push(p3);
            return;
        }
        p01 = mul(add(p0, p1), 0.5);
        p12 = mul(add(p1, p2), 0.5);
        p23 = mul(add(p2, p3), 0.5);
        p012 = mul(add(p01, p12), 0.5);
        p123 = mul(add(p12, p23), 0.5);
        p0123 = mul(add(p012, p123), 0.5);
        flattenCubic(p0, p01, p012, p0123, tolerance, output, depth + 1);
        flattenCubic(p0123, p123, p23, p3, tolerance, output, depth + 1);
    }

    function pushUnique(items, item) {
        var i;
        for (i = 0; i < items.length; i++) {
            if (items[i] === item) { return; }
        }
        items.push(item);
    }

    function addSegment(segments, a, b, style, source, minimumLength) {
        if (distance(a, b) > minimumLength) {
            segments.push({ a: a, b: b, style: style, source: source });
        }
    }

    function collectPath(path, segments, originals, curveTolerance, minimumLength) {
        var points, style, segmentCount, i, j, p0, p1, p2, p3, polyline, k;
        try {
            if (path.locked || path.hidden || path.guides || path.clipping || path.pathPoints.length < 2) { return; }
            points = path.pathPoints;
            style = styleFromPath(path);
            segmentCount = path.closed ? points.length : points.length - 1;
            for (i = 0; i < segmentCount; i++) {
                j = (i + 1) % points.length;
                p0 = fromArray(points[i].anchor);
                p1 = fromArray(points[i].rightDirection);
                p2 = fromArray(points[j].leftDirection);
                p3 = fromArray(points[j].anchor);
                if (distance(p0, p1) <= EPS && distance(p2, p3) <= EPS) {
                    addSegment(segments, p0, p3, style, path, minimumLength);
                } else {
                    polyline = [p0];
                    flattenCubic(p0, p1, p2, p3, curveTolerance, polyline, 0);
                    for (k = 0; k < polyline.length - 1; k++) {
                        addSegment(segments, polyline[k], polyline[k + 1], style, path, minimumLength);
                    }
                }
            }
            pushUnique(originals, path);
        } catch (ignore) {}
    }

    function collectItem(item, segments, originals, curveTolerance, minimumLength) {
        var i;
        if (!item) { return; }
        try {
            if (item.locked || item.hidden) { return; }
            if (item.typename === "PathItem") {
                collectPath(item, segments, originals, curveTolerance, minimumLength);
            } else if (item.typename === "CompoundPathItem") {
                for (i = 0; i < item.pathItems.length; i++) {
                    collectPath(item.pathItems[i], segments, originals, curveTolerance, minimumLength);
                }
            } else if (item.typename === "GroupItem") {
                for (i = 0; i < item.pageItems.length; i++) {
                    collectItem(item.pageItems[i], segments, originals, curveTolerance, minimumLength);
                }
            }
        } catch (ignore) {}
    }

    function sameInfiniteLine(segment, group, tolerance) {
        var u = canonicalUnit(segment.a, segment.b);
        var segmentLength = distance(segment.a, segment.b);
        var angleTolerance = tolerance / Math.max(Math.min(segmentLength, group.referenceLength), tolerance);
        if (angleTolerance > 0.02) { angleTolerance = 0.02; }
        if (abs(cross(u, group.u)) > angleTolerance) { return false; }
        if (abs(cross(sub(segment.a, group.origin), group.u)) > tolerance) { return false; }
        if (abs(cross(sub(segment.b, group.origin), group.u)) > tolerance) { return false; }
        return true;
    }

    function groupCollinearSegments(segments, tolerance) {
        var groups = [], i, j, group, matched;
        for (i = 0; i < segments.length; i++) {
            matched = false;
            for (j = 0; j < groups.length; j++) {
                if (sameInfiniteLine(segments[i], groups[j], tolerance)) {
                    groups[j].segments.push(segments[i]);
                    matched = true;
                    break;
                }
            }
            if (!matched) {
                group = {
                    origin: segments[i].a,
                    u: canonicalUnit(segments[i].a, segments[i].b),
                    referenceLength: distance(segments[i].a, segments[i].b),
                    segments: [segments[i]]
                };
                groups.push(group);
            }
        }
        return groups;
    }

    function numericSort(a, b) { return a - b; }

    function clusteredBreakpoints(values, tolerance) {
        var result = [], clusterSum, clusterCount, i, currentAverage;
        if (!values.length) { return result; }
        values.sort(numericSort);
        clusterSum = values[0]; clusterCount = 1;
        for (i = 1; i < values.length; i++) {
            currentAverage = clusterSum / clusterCount;
            if (values[i] - currentAverage <= tolerance) {
                clusterSum += values[i]; clusterCount++;
            } else {
                result.push(clusterSum / clusterCount);
                clusterSum = values[i]; clusterCount = 1;
            }
        }
        result.push(clusterSum / clusterCount);
        return result;
    }

    function projectInterval(segment, group) {
        var t1 = dot(sub(segment.a, group.origin), group.u);
        var t2 = dot(sub(segment.b, group.origin), group.u);
        return t1 <= t2 ? { start: t1, end: t2, segment: segment } : { start: t2, end: t1, segment: segment };
    }

    function splitAndDedupeGroup(group, tolerance, output) {
        var intervals = [], values = [], breaks, i, j, mid, covering, interval, a, b;
        for (i = 0; i < group.segments.length; i++) {
            interval = projectInterval(group.segments[i], group);
            intervals.push(interval);
            values.push(interval.start); values.push(interval.end);
        }
        breaks = clusteredBreakpoints(values, tolerance);
        for (i = 0; i < breaks.length - 1; i++) {
            if (breaks[i + 1] - breaks[i] <= EPS) { continue; }
            mid = (breaks[i] + breaks[i + 1]) / 2;
            covering = [];
            for (j = 0; j < intervals.length; j++) {
                if (intervals[j].start <= mid + tolerance && intervals[j].end >= mid - tolerance) {
                    covering.push(intervals[j]);
                }
            }
            if (!covering.length) { continue; }
            a = add(group.origin, mul(group.u, breaks[i]));
            b = add(group.origin, mul(group.u, breaks[i + 1]));
            output.push({ a: a, b: b, style: covering[0].segment.style, overlapped: covering.length > 1 });
        }
    }

    function buildOutputSegments(groups, tolerance) {
        var output = [], i;
        for (i = 0; i < groups.length; i++) { splitAndDedupeGroup(groups[i], tolerance, output); }
        return output;
    }

    function applyStyle(path, style, overlapped, dashLength, gapLength) {
        path.filled = false;
        path.stroked = true;
        path.strokeWidth = style.width;
        path.strokeColor = cloneColor(style.color);
        path.opacity = style.opacity;
        try { if (style.cap !== null) { path.strokeCap = style.cap; } } catch (ignoreCap) {}
        try { if (style.join !== null) { path.strokeJoin = style.join; } } catch (ignoreJoin) {}
        try { path.strokeMiterLimit = style.miterLimit; } catch (ignoreMiter) {}
        if (overlapped) {
            path.strokeDashes = [dashLength, gapLength];
            path.strokeDashOffset = 0;
        } else {
            path.strokeDashes = cloneArray(style.dashes);
            path.strokeDashOffset = style.dashOffset;
        }
    }

    function render(doc, outputSegments, originals, dashLength, gapLength) {
        var resultGroup = doc.activeLayer.groupItems.add();
        var created = [], i, path;
        resultGroup.name = "Split_Dedupe_Result";
        try {
            for (i = 0; i < outputSegments.length; i++) {
                path = resultGroup.pathItems.add();
                path.setEntirePath([
                    [outputSegments[i].a.x, outputSegments[i].a.y],
                    [outputSegments[i].b.x, outputSegments[i].b.y]
                ]);
                path.closed = false;
                applyStyle(path, outputSegments[i].style, outputSegments[i].overlapped, dashLength, gapLength);
                created.push(path);
            }
        } catch (error) {
            try { resultGroup.remove(); } catch (ignoreRemove) {}
            throw error;
        }
        for (i = originals.length - 1; i >= 0; i--) {
            try { originals[i].remove(); } catch (ignoreOriginal) {}
        }
        return resultGroup;
    }

    function parsePositive(text, label) {
        var value = parseFloat(String(text).replace(",", "."));
        if (isNaN(value) || value <= 0) { throw new Error(label + "必须是大于 0 的数字。"); }
        return value;
    }

    function showDialog() {
        var win = new Window("dialog", "MooTop · 线段拆分去重 v" + VERSION);
        var description = win.add("statictext", undefined, "拆分所选路径，去除重叠线段，并将重叠部分转为虚线。", { multiline: true });
        var toleranceGroup = win.add("group");
        var dashGroup = win.add("group");
        var gapGroup = win.add("group");
        var toleranceInput, dashInput, gapInput, buttons, footer;
        description.preferredSize.width = 380;
        toleranceGroup.add("statictext", undefined, "重叠误差（mm）");
        toleranceInput = toleranceGroup.add("edittext", undefined, "0.1"); toleranceInput.characters = 8;
        dashGroup.add("statictext", undefined, "虚线长度（mm）");
        dashInput = dashGroup.add("edittext", undefined, "2"); dashInput.characters = 8;
        gapGroup.add("statictext", undefined, "虚线间隔（mm）");
        gapInput = gapGroup.add("edittext", undefined, "1"); gapInput.characters = 8;
        buttons = win.add("group"); buttons.alignment = "right";
        buttons.add("button", undefined, "取消", { name: "cancel" });
        buttons.add("button", undefined, "开始处理", { name: "ok" });
        footer = win.add("statictext", undefined, "mootop.top");
        footer.alignment = "center";
        if (win.show() !== 1) { return null; }
        return {
            tolerance: parsePositive(toleranceInput.text, "重叠误差") * PT_PER_MM,
            dash: parsePositive(dashInput.text, "虚线长度") * PT_PER_MM,
            gap: parsePositive(gapInput.text, "虚线间隔") * PT_PER_MM
        };
    }

    function main() {
        var doc, settings, selection, segments = [], originals = [], i, groups, output, resultGroup, overlapCount = 0;
        if (!app.documents.length) { alert("请先打开一个 Illustrator 文档。", "MooTop"); return; }
        doc = app.activeDocument;
        selection = doc.selection;
        if (!selection || !selection.length) { alert("请先选择至少一条路径、复合路径或编组。", "MooTop"); return; }
        try { settings = showDialog(); } catch (dialogError) { alert(dialogError.message, "参数错误"); return; }
        if (!settings) { return; }
        for (i = 0; i < selection.length; i++) {
            collectItem(selection[i], segments, originals, settings.tolerance / 2, settings.tolerance / 20);
        }
        if (!segments.length) {
            alert("所选对象中没有可处理的路径。\n已跳过剪切路径、参考线、锁定和隐藏对象。", "MooTop");
            return;
        }
        groups = groupCollinearSegments(segments, settings.tolerance);
        output = buildOutputSegments(groups, settings.tolerance);
        for (i = 0; i < output.length; i++) { if (output[i].overlapped) { overlapCount++; } }
        try {
            resultGroup = render(doc, output, originals, settings.dash, settings.gap);
            doc.selection = null;
            resultGroup.selected = true;
            alert(
                "处理完成。\n\n原始线段：" + segments.length +
                "\n输出线段：" + output.length +
                "\n虚线重叠区段：" + overlapCount +
                "\n结果组：Split_Dedupe_Result",
                "MooTop · 完成"
            );
        } catch (error) {
            alert("处理失败，原路径未删除。\n\n" + error.message, "MooTop · 错误");
        }
    }

    main();
}());
