package ir.amirhesambandegan.sdk.model

import kotlin.time.ExperimentalTime
import kotlin.time.Instant
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

enum class IrisConnectionState {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    RECONNECTING,
    ERROR
}

/**
 * Decodes either ISO-8601 UTC timestamps (emitted by NestJS `Date.toISOString()`)
 * or numeric epoch-millisecond timestamps into epoch milliseconds [Long].
 */
object FlexibleEpochMillisSerializer : KSerializer<Long> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("FlexibleEpochMillis", PrimitiveKind.STRING)

    @OptIn(ExperimentalTime::class)
    override fun serialize(encoder: Encoder, value: Long) {
        encoder.encodeString(Instant.fromEpochMilliseconds(value).toString())
    }

    @OptIn(ExperimentalTime::class)
    override fun deserialize(decoder: Decoder): Long {
        if (decoder is JsonDecoder) {
            val element = decoder.decodeJsonElement()
            val primitive = element as? JsonPrimitive
                ?: throw SerializationException("Expected JSON primitive for timestamp, got $element")
            if (!primitive.isString) {
                return primitive.longOrNull
                    ?: throw SerializationException("Invalid numeric timestamp: $primitive")
            }
            val raw = primitive.content.trim()
            return raw.toLongOrNull() ?: Instant.parse(raw).toEpochMilliseconds()
        }
        val raw = decoder.decodeString().trim()
        return raw.toLongOrNull() ?: Instant.parse(raw).toEpochMilliseconds()
    }
}

@Serializable
data class IrisNotification(
    val messageId: String,
    val notificationId: String,
    val title: String,
    val body: String,
    val priority: String = "NORMAL",
    val payload: JsonObject? = null,
    @Serializable(with = FlexibleEpochMillisSerializer::class)
    val timestamp: Long
) {
    /** Convenience accessor for string values inside [payload]. */
    fun payloadString(key: String): String? = payload?.get(key)?.jsonPrimitive?.contentOrNull
}

@Serializable
data class RegisterDeviceRequest(
    val deviceUuid: String,
    val userId: String? = null,
    val platform: String,
    val appVersion: String,
    val deviceModel: String
)

@Serializable
data class RegisterDeviceResponse(
    val device: RegisteredDeviceDto,
    val accessToken: String
)

@Serializable
data class RegisteredDeviceDto(
    val id: String,
    val deviceUuid: String,
    val userId: String? = null
)

@Serializable
data class TopicSubscriptionRequest(
    val topics: List<String>
)