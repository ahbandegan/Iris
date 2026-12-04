package ir.amirhesambandegan.sdk.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "notifications")
data class NotificationEntity(
    @PrimaryKey val messageId: String,
    val notificationId: String,
    val title: String,
    val body: String,
    val priority: String,
    val payloadJson: String?,
    val timestamp: Long,
    val isRead: Boolean = false
)