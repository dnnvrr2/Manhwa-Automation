package com.alightcreative.engine.model.text;

import com.alightcreative.engine.model.spline.CBKnot;
import com.alightcreative.engine.model.spline.CompoundCubicBSpline;
import com.alightcreative.engine.model.spline.CubicBSpline;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Clean-room text layout and shaping engine simulating Android's StaticLayout
 * and Alight Motion's StyledText shaping pipeline.
 */
public class TextLayouter {

    public static class TextLine {
        private final String text;
        private final float xOffset;
        private final float yOffset;
        private final float width;
        private final float height;
        private final float baseline;

        public TextLine(String text, float xOffset, float yOffset, float width, float height, float baseline) {
            this.text = text;
            this.xOffset = xOffset;
            this.yOffset = yOffset;
            this.width = width;
            this.height = height;
            this.baseline = baseline;
        }

        public String getText() {
            return text;
        }

        public float getXOffset() {
            return xOffset;
        }

        public float getYOffset() {
            return yOffset;
        }

        public float getWidth() {
            return width;
        }

        public float getHeight() {
            return height;
        }

        public float getBaseline() {
            return baseline;
        }
    }

    public static class TextLayoutResult {
        private final List<TextLine> lines;
        private final float totalWidth;
        private final float totalHeight;

        public TextLayoutResult(List<TextLine> lines, float totalWidth, float totalHeight) {
            this.lines = lines != null ? lines : Collections.emptyList();
            this.totalWidth = totalWidth;
            this.totalHeight = totalHeight;
        }

        public List<TextLine> getLines() {
            return lines;
        }

        public float getTotalWidth() {
            return totalWidth;
        }

        public float getTotalHeight() {
            return totalHeight;
        }
    }

    /**
     * Lays out styled text with font metrics and wrapping constraints.
     */
    public static TextLayoutResult layout(StyledText styledText, FontManager fontManager) {
        if (styledText == null) {
            return new TextLayoutResult(Collections.emptyList(), 0.0f, 0.0f);
        }
        if (fontManager == null) {
            fontManager = FontManager.getInstance();
        }

        FontDescriptor font = fontManager.resolveFont(styledText.getFont());
        float fontSize = styledText.getFontSize();
        float wrapWidth = styledText.getWrapWidth();
        float letterSpacing = styledText.getLetterSpacing();
        float lineSpacing = styledText.getLineSpacingMultiplier();

        float ascent = font.calculateAscent(fontSize);
        float descent = font.calculateDescent(fontSize);
        float lineHeight = font.calculateLineHeight(fontSize, lineSpacing);

        String text = styledText.getText();
        String[] rawParagraphs = text.split("\r?\n", -1);

        List<String> wrappedLines = new ArrayList<>();
        for (String paragraph : rawParagraphs) {
            if (wrapWidth <= 0 || paragraph.isEmpty()) {
                wrappedLines.add(paragraph);
                continue;
            }

            // Word wrap
            String[] words = paragraph.split("(?<=\\s)|(?=\\s)");
            StringBuilder currentLine = new StringBuilder();
            float currentWidth = 0.0f;

            for (String word : words) {
                float wordWidth = fontManager.measureStringWidth(word, fontSize, letterSpacing);
                if (currentLine.length() > 0 && currentWidth + wordWidth > wrapWidth) {
                    wrappedLines.add(currentLine.toString());
                    currentLine = new StringBuilder();
                    currentWidth = 0.0f;
                    // If single word exceeds wrapWidth on an empty line, split by char
                    if (wordWidth > wrapWidth) {
                        for (int i = 0; i < word.length(); i++) {
                            char c = word.charAt(i);
                            float charWidth = fontManager.getCharAdvance(c, fontSize) + letterSpacing;
                            if (currentWidth + charWidth > wrapWidth && currentLine.length() > 0) {
                                wrappedLines.add(currentLine.toString());
                                currentLine = new StringBuilder();
                                currentWidth = 0.0f;
                            }
                            currentLine.append(c);
                            currentWidth += charWidth;
                        }
                        continue;
                    }
                }
                currentLine.append(word);
                currentWidth += wordWidth;
            }
            wrappedLines.add(currentLine.toString());
        }

        // Measure widths and determine container bounds
        float maxLineWidth = 0.0f;
        List<Float> lineWidths = new ArrayList<>();
        for (String lineStr : wrappedLines) {
            float w = fontManager.measureStringWidth(lineStr, fontSize, letterSpacing);
            lineWidths.add(w);
            if (w > maxLineWidth) {
                maxLineWidth = w;
            }
        }

        float containerWidth = wrapWidth > 0 ? wrapWidth : maxLineWidth;
        float totalHeight = wrappedLines.size() * lineHeight;

        List<TextLine> resultLines = new ArrayList<>();
        for (int i = 0; i < wrappedLines.size(); i++) {
            String lineStr = wrappedLines.get(i);
            float w = lineWidths.get(i);
            float y = i * lineHeight;
            float baseline = y + ascent;

            float x;
            switch (styledText.getAlign()) {
                case CENTER:
                    x = (containerWidth - w) / 2.0f;
                    break;
                case RIGHT:
                    x = containerWidth - w;
                    break;
                case LEFT:
                default:
                    x = 0.0f;
                    break;
            }
            resultLines.add(new TextLine(lineStr, x, y, w, lineHeight, baseline));
        }

        return new TextLayoutResult(resultLines, containerWidth, totalHeight);
    }

    /**
     * Calculates the bounding dimensions of styled text (width and height).
     */
    public static float[] getTextDimensions(StyledText styledText, FontManager fontManager) {
        TextLayoutResult layout = layout(styledText, fontManager);
        return new float[]{layout.getTotalWidth(), layout.getTotalHeight()};
    }

    /**
     * Converts laid-out styled text into vector contours (CompoundCubicBSpline)
     * representing the glyph bounding paths for vector operations and path deformations.
     */
    public static CompoundCubicBSpline getTextPath(StyledText styledText, FontManager fontManager) {
        TextLayoutResult layoutResult = layout(styledText, fontManager);
        CompoundCubicBSpline compoundSpline = new CompoundCubicBSpline();

        for (TextLine line : layoutResult.getLines()) {
            if (line.getText().trim().isEmpty()) {
                continue;
            }
            float x = line.getXOffset();
            float y = line.getYOffset();
            float w = line.getWidth();
            float h = line.getHeight();

            // Construct contour rectangle for vector representation
            CubicBSpline contour = new CubicBSpline(true);
            contour.addKnot(new CBKnot(x, y));
            contour.addKnot(new CBKnot(x + w, y));
            contour.addKnot(new CBKnot(x + w, y + h));
            contour.addKnot(new CBKnot(x, y + h));
            compoundSpline.addContour(contour);
        }

        return compoundSpline;
    }
}
