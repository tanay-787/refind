package expo.modules.mlkitocr

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class ExpoMlkitOcrModule : Module() {
  // Reuse a single ML Kit client across calls instead of allocating/leaking native
  // C++ recognizer resources on every screenshot.
  private val recognizer: TextRecognizer by lazy {
    TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
  }

  override fun definition() = ModuleDefinition {
    Name("ExpoMlkitOcr")

    OnDestroy {
      try {
        recognizer.close()
      } catch (_: Exception) {}
    }

    AsyncFunction("recognizeText") Coroutine { imageUri: String, _detectorType: String? ->
      withContext(Dispatchers.Default) {
        val context = appContext.reactContext
          ?: throw IllegalStateException("React application context is null")

        val bitmap = loadBitmap(context, imageUri)
          ?: throw IllegalArgumentException("Failed to load image from URI: $imageUri")

        try {
          val image = InputImage.fromBitmap(bitmap, 0)
          val visionText: Text = recognizer.process(image).await()
          convertTextToMap(visionText, 0.0, 0.0, 1.0)
        } finally {
          if (!bitmap.isRecycled) {
            bitmap.recycle()
          }
        }
      }
    }

    AsyncFunction("recognizeTiled") Coroutine {
      imageUri: String,
      maxTileWidth: Int,
      overlapPx: Int,
      maxScale: Double ->
      withContext(Dispatchers.Default) {
        val context = appContext.reactContext
          ?: throw IllegalStateException("React application context is null")

        val source = loadBitmap(context, imageUri)
          ?: throw IllegalArgumentException("Failed to load image from URI: $imageUri")

        try {
          val width = source.width
          val height = source.height
          val halfWidth = width / 2
          val clampedOverlap = max(0, overlapPx)
          val targetMaxW = max(1, maxTileWidth)
          val clampedMaxScale = max(1.0, maxScale)

          val tileSpecs = listOf(
            Pair(0, min(width, halfWidth + clampedOverlap)),
            Pair(max(0, halfWidth - clampedOverlap), width - max(0, halfWidth - clampedOverlap)),
          )

          val combinedBlocks = mutableListOf<Map<String, Any>>()
          val combinedText = StringBuilder()

          for ((cropX, cropWidth) in tileSpecs) {
            if (cropWidth <= 0 || height <= 0) continue

            val tileBitmap = Bitmap.createBitmap(source, cropX, 0, cropWidth, height)
            var scaledBitmap: Bitmap? = null
            try {
              val rawScale = targetMaxW.toDouble() / cropWidth.toDouble()
              val effectiveScale = min(clampedMaxScale, max(1.0, rawScale))

              val inputBitmap: Bitmap = if (effectiveScale > 1.01) {
                val targetW = (cropWidth * effectiveScale).roundToInt()
                val targetH = (height * effectiveScale).roundToInt()
                val created = Bitmap.createScaledBitmap(tileBitmap, targetW, targetH, true)
                scaledBitmap = created
                created
              } else {
                tileBitmap
              }

              val actualScale = if (scaledBitmap != null) effectiveScale else 1.0
              val image = InputImage.fromBitmap(inputBitmap, 0)
              val visionText: Text = recognizer.process(image).await()

              if (visionText.text.isNotEmpty()) {
                if (combinedText.isNotEmpty()) combinedText.append('\n')
                combinedText.append(visionText.text)
              }

              combinedBlocks.addAll(
                convertBlocks(visionText, cropX.toDouble(), 0.0, actualScale)
              )
            } finally {
              val scaled = scaledBitmap
              if (scaled != null && scaled !== tileBitmap && !scaled.isRecycled) {
                scaled.recycle()
              }
              if (tileBitmap !== source && !tileBitmap.isRecycled) {
                tileBitmap.recycle()
              }
            }
          }

          // Fallback to single global pass if tiles returned no text/blocks
          if (combinedText.isEmpty() && combinedBlocks.isEmpty()) {
            val globalImage = InputImage.fromBitmap(source, 0)
            val globalText: Text = recognizer.process(globalImage).await()
            convertTextToMap(globalText, 0.0, 0.0, 1.0)
          } else {
            mapOf(
              "text" to combinedText.toString(),
              "blocks" to combinedBlocks,
            )
          }
        } finally {
          if (!source.isRecycled) {
            source.recycle()
          }
        }
      }
    }

    AsyncFunction("getAvailableLanguages") {
      listOf("latin")
    }
  }

  private fun loadBitmap(context: Context, uri: String): Bitmap? {
    return try {
      if (uri.startsWith("http://") || uri.startsWith("https://")) {
        return downloadBitmap(uri)
      }
      val cleanPath = if (uri.startsWith("file://")) uri.substring(7) else uri
      val file = File(cleanPath)
      if (file.exists()) {
        val decoded = BitmapFactory.decodeFile(cleanPath)
        if (decoded != null) return decoded
      }
      val contentUri = Uri.parse(uri)
      context.contentResolver.openInputStream(contentUri)?.use { stream ->
        BitmapFactory.decodeStream(stream)
      }
    } catch (e: Exception) {
      e.printStackTrace()
      null
    }
  }

  private fun downloadBitmap(urlString: String): Bitmap? {
    var connection: HttpURLConnection? = null
    var inputStream: InputStream? = null
    return try {
      val url = URL(urlString)
      connection = url.openConnection() as HttpURLConnection
      connection.connectTimeout = 15000
      connection.readTimeout = 15000
      connection.requestMethod = "GET"
      connection.doInput = true
      connection.connect()
      if (connection.responseCode == HttpURLConnection.HTTP_OK) {
        inputStream = connection.inputStream
        BitmapFactory.decodeStream(inputStream)
      } else {
        null
      }
    } catch (e: Exception) {
      null
    } finally {
      inputStream?.close()
      connection?.disconnect()
    }
  }

  private fun convertTextToMap(
    visionText: Text,
    offsetX: Double,
    offsetY: Double,
    scale: Double,
  ): Map<String, Any> {
    return mapOf(
      "text" to visionText.text,
      "blocks" to convertBlocks(visionText, offsetX, offsetY, scale),
    )
  }

  private fun convertBlocks(
    visionText: Text,
    offsetX: Double,
    offsetY: Double,
    scale: Double,
  ): List<Map<String, Any>> {
    return visionText.textBlocks.map { block ->
      val linesList = block.lines.map { line ->
        val elementsList = line.elements.map { element ->
          mapOf(
            "text" to element.text,
            "frame" to getFrameMap(element.boundingBox, offsetX, offsetY, scale)
          )
        }
        mapOf(
          "text" to line.text,
          "frame" to getFrameMap(line.boundingBox, offsetX, offsetY, scale),
          "elements" to elementsList
        )
      }
      mapOf(
        "text" to block.text,
        "frame" to getFrameMap(block.boundingBox, offsetX, offsetY, scale),
        "lines" to linesList
      )
    }
  }

  private fun getFrameMap(
    boundingBox: android.graphics.Rect?,
    offsetX: Double,
    offsetY: Double,
    scale: Double,
  ): Map<String, Double> {
    val inv = if (scale > 0.0) 1.0 / scale else 1.0
    return mapOf(
      "x" to ((boundingBox?.left?.toDouble() ?: 0.0) * inv + offsetX),
      "y" to ((boundingBox?.top?.toDouble() ?: 0.0) * inv + offsetY),
      "width" to ((boundingBox?.width()?.toDouble() ?: 0.0) * inv),
      "height" to ((boundingBox?.height()?.toDouble() ?: 0.0) * inv)
    )
  }
}
