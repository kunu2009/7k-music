package com.music7k.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import kotlin.math.min

object VinylArtworkRenderer {

    fun extractAccentColor(source: Bitmap): Int {
        val scaled = Bitmap.createScaledBitmap(source, 24, 24, true)
        var rSum = 0L
        var gSum = 0L
        var bSum = 0L
        var weightSum = 0L

        for (y in 2 until 22) {
            for (x in 2 until 22) {
                val pixel = scaled.getPixel(x, y)
                val r = Color.red(pixel)
                val g = Color.green(pixel)
                val b = Color.blue(pixel)
                val maxCh = maxOf(r, g, b)
                val minCh = minOf(r, g, b)
                val chroma = maxCh - minCh
                val luma = (r * 299 + g * 587 + b * 114) / 1000
                if (luma in 30..235) {
                    val weight = (1 + chroma / 12).toLong()
                    rSum += r * weight
                    gSum += g * weight
                    bSum += b * weight
                    weightSum += weight
                }
            }
        }
        if (scaled != source) scaled.recycle()

        if (weightSum <= 0L) return Color.parseColor("#1D4ED8")

        val avgR = (rSum / weightSum).toInt().coerceIn(0, 255)
        val avgG = (gSum / weightSum).toInt().coerceIn(0, 255)
        val avgB = (bSum / weightSum).toInt().coerceIn(0, 255)

        val hsv = FloatArray(3)
        Color.RGBToHSV(avgR, avgG, avgB, hsv)
        hsv[1] = hsv[1].coerceAtLeast(0.55f).coerceAtMost(0.92f)
        hsv[2] = hsv[2].coerceAtLeast(0.42f).coerceAtMost(0.78f)
        return Color.HSVToColor(hsv)
    }

    fun renderLockscreenCoverArt(source: Bitmap, targetSize: Int = 720): Bitmap {
        val w = source.width.coerceAtLeast(1)
        val h = source.height.coerceAtLeast(1)

        // Strip uniform dark letterbox bars (common on 4:3 YouTube hqdefault thumbnails) up to 15% per edge
        val maxTrim = (h * 0.15f).toInt()
        var topTrim = 0
        var bottomTrim = h

        fun isDarkBarRow(y: Int): Boolean {
            val step = (w / 12).coerceAtLeast(1)
            var samples = 0
            var lumaSum = 0L
            var maxChannel = 0
            var x = step / 2
            while (x < w) {
                val p = source.getPixel(x, y)
                val r = Color.red(p)
                val g = Color.green(p)
                val b = Color.blue(p)
                lumaSum += (r * 299 + g * 587 + b * 114) / 1000
                maxChannel = maxOf(maxChannel, r, g, b)
                samples += 1
                x += step
            }
            if (samples == 0) return false
            return (lumaSum / samples) < 16 && maxChannel < 28
        }

        while (topTrim < maxTrim && isDarkBarRow(topTrim)) {
            topTrim += 1
        }
        while (bottomTrim > h - maxTrim && bottomTrim - 1 > topTrim && isDarkBarRow(bottomTrim - 1)) {
            bottomTrim -= 1
        }

        val activeH = (bottomTrim - topTrim).coerceAtLeast(1)
        val cropDim = min(w, activeH)
        val srcLeft = ((w - cropDim) / 2).coerceIn(0, (w - cropDim).coerceAtLeast(0))
        val srcTop = (topTrim + (activeH - cropDim) / 2).coerceIn(0, (h - cropDim).coerceAtLeast(0))

        val output = Bitmap.createBitmap(targetSize, targetSize, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val srcRect = android.graphics.Rect(srcLeft, srcTop, srcLeft + cropDim, srcTop + cropDim)
        val dstRect = RectF(0f, 0f, targetSize.toFloat(), targetSize.toFloat())
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        canvas.drawBitmap(source, srcRect, dstRect, paint)
        return output
    }

    fun renderLockscreenVinyl(source: Bitmap, accentColor: Int): Bitmap {
        val size = 512
        val cx = size / 2f
        val cy = size / 2f
        val output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)

        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = RadialGradient(
                cx,
                cy,
                size * 0.72f,
                intArrayOf(
                    Color.argb(255, Color.red(accentColor), Color.green(accentColor), Color.blue(accentColor)),
                    Color.parseColor("#0A1022"),
                    Color.parseColor("#040711")
                ),
                floatArrayOf(0f, 0.58f, 1f),
                Shader.TileMode.CLAMP
            )
        }
        canvas.drawRect(0f, 0f, size.toFloat(), size.toFloat(), bgPaint)

        drawVinylDiscOnCanvas(
            canvas = canvas,
            source = source,
            cx = cx,
            cy = cy,
            discRadius = size * 0.43f,
            drawShadow = true
        )
        return output
    }

    fun renderTransparentVinylDisc(source: Bitmap, size: Int = 320): Bitmap {
        val output = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        drawVinylDiscOnCanvas(
            canvas = canvas,
            source = source,
            cx = size / 2f,
            cy = size / 2f,
            discRadius = size * 0.46f,
            drawShadow = true
        )
        return output
    }

    fun renderDefaultLogoDisc(context: Context): Bitmap {
        val raw = BitmapFactory.decodeResource(context.resources, R.mipmap.ic_launcher_round)
            ?: Bitmap.createBitmap(192, 192, Bitmap.Config.ARGB_8888).apply {
                eraseColor(Color.parseColor("#1E3A8A"))
            }
        val disc = renderTransparentVinylDisc(raw, 320)
        if (!raw.isRecycled) raw.recycle()
        return disc
    }

    fun renderWidgetBackdrop(accentColor: Int, width: Int = 680, height: Int = 270): Bitmap {
        val output = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val rect = RectF(2f, 2f, width - 2f, height - 2f)
        val corner = 44f

        // Base dark midnight cobalt card with radial song-cover glow behind turntable
        val basePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = RadialGradient(
                width * 0.22f,
                height * 0.5f,
                width * 0.68f,
                intArrayOf(
                    Color.argb(235, Color.red(accentColor), Color.green(accentColor), Color.blue(accentColor)),
                    Color.parseColor("#EB09132B"),
                    Color.parseColor("#F4040712")
                ),
                floatArrayOf(0f, 0.55f, 1f),
                Shader.TileMode.CLAMP
            )
        }
        canvas.drawRoundRect(rect, corner, corner, basePaint)

        // Crisp subtle glass border
        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2.5f
            color = Color.argb(72, 186, 230, 253)
        }
        canvas.drawRoundRect(rect, corner, corner, borderPaint)
        return output
    }

    fun renderMiniBarBackdrop(accentColor: Int, width: Int = 680, height: Int = 148): Bitmap {
        val output = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val rect = RectF(2f, 2f, width - 2f, height - 2f)
        val corner = height / 2f

        val basePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f,
                0f,
                width.toFloat(),
                0f,
                intArrayOf(
                    Color.argb(235, Color.red(accentColor), Color.green(accentColor), Color.blue(accentColor)),
                    Color.parseColor("#EB09132B"),
                    Color.parseColor("#F4040712")
                ),
                floatArrayOf(0f, 0.42f, 1f),
                Shader.TileMode.CLAMP
            )
        }
        canvas.drawRoundRect(rect, corner, corner, basePaint)

        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2.5f
            color = Color.argb(76, 186, 230, 253)
        }
        canvas.drawRoundRect(rect, corner, corner, borderPaint)
        return output
    }

    private fun drawVinylDiscOnCanvas(
        canvas: Canvas,
        source: Bitmap,
        cx: Float,
        cy: Float,
        discRadius: Float,
        drawShadow: Boolean
    ) {
        if (drawShadow) {
            val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.argb(170, 0, 0, 0)
            }
            canvas.drawCircle(cx, cy + discRadius * 0.04f, discRadius + 6f, shadowPaint)
        }

        val platterPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = RadialGradient(
                cx,
                cy,
                discRadius,
                intArrayOf(
                    Color.parseColor("#1E2230"),
                    Color.parseColor("#0D1018"),
                    Color.parseColor("#1A1E2A"),
                    Color.parseColor("#080A11")
                ),
                floatArrayOf(0.58f, 0.76f, 0.90f, 1f),
                Shader.TileMode.CLAMP
            )
        }
        canvas.drawCircle(cx, cy, discRadius, platterPaint)

        val groovePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = (discRadius / 180f).coerceAtLeast(1f)
        }
        val labelRadius = discRadius * 0.62f
        val grooveStep = (discRadius - labelRadius) / 14f
        var r = labelRadius + grooveStep
        var idx = 0
        while (r < discRadius - 4f) {
            groovePaint.color = if (idx % 2 == 0) {
                Color.argb(40, 255, 255, 255)
            } else {
                Color.argb(90, 0, 0, 0)
            }
            canvas.drawCircle(cx, cy, r, groovePaint)
            r += grooveStep
            idx += 1
        }

        val sheenPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                cx - discRadius,
                cy - discRadius,
                cx + discRadius,
                cy + discRadius,
                intArrayOf(
                    Color.argb(0, 255, 255, 255),
                    Color.argb(30, 255, 255, 255),
                    Color.argb(0, 255, 255, 255)
                ),
                floatArrayOf(0.28f, 0.50f, 0.72f),
                Shader.TileMode.CLAMP
            )
        }
        canvas.drawCircle(cx, cy, discRadius, sheenPaint)

        val rimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = (discRadius / 90f).coerceAtLeast(1.8f)
            color = Color.argb(96, 210, 228, 255)
        }
        canvas.drawCircle(cx, cy, discRadius - 1.5f, rimPaint)

        val minDim = min(source.width, source.height).toFloat().coerceAtLeast(1f)
        val scale = (labelRadius * 2f) / minDim
        val shader = BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
        val matrix = Matrix().apply {
            val dx = cx - (source.width * scale) / 2f
            val dy = cy - (source.height * scale) / 2f
            setScale(scale, scale)
            postTranslate(dx, dy)
        }
        shader.setLocalMatrix(matrix)

        val artPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.shader = shader
        }
        canvas.drawCircle(cx, cy, labelRadius, artPaint)

        val labelRimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = (discRadius / 75f).coerceAtLeast(2f)
            color = Color.argb(150, 255, 255, 255)
        }
        canvas.drawCircle(cx, cy, labelRadius, labelRimPaint)

        val spindleOuter = (discRadius * 0.085f).coerceAtLeast(10f)
        val spindleInner = (discRadius * 0.05f).coerceAtLeast(6f)
        canvas.drawCircle(cx, cy, spindleOuter, Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(235, 224, 236, 255)
        })
        canvas.drawCircle(cx, cy, spindleInner, Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#070B14")
        })
    }
}
