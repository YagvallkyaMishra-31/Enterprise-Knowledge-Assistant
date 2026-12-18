package com.knowledgeassistant.backend.service.impl;

import com.knowledgeassistant.backend.dto.DocumentResponse;
import com.knowledgeassistant.backend.entity.Document;
import com.knowledgeassistant.backend.entity.User;
import com.knowledgeassistant.backend.exception.DocumentNotFoundException;
import com.knowledgeassistant.backend.repository.DocumentRepository;
import com.knowledgeassistant.backend.repository.UserRepository;
import com.knowledgeassistant.backend.service.DocumentService;
import com.knowledgeassistant.backend.service.FileStorageService;
import com.knowledgeassistant.backend.service.RagIntegrationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.time.Instant;
import java.time.Duration;
import java.util.HexFormat;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.io.IOException;
import com.knowledgeassistant.backend.entity.UploadStatus;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import java.util.UUID;

/**
 * Implementation of {@link DocumentService}.
 *
 * <p>Coordinates between file storage and the document database table.
 * Every query is scoped by user ID to enforce ownership isolation (USP #5).</p>
 */
@Service
public class DocumentServiceImpl implements DocumentService {

    private static final Logger log = LoggerFactory.getLogger(DocumentServiceImpl.class);

    private final DocumentRepository documentRepository;
    private final UserRepository userRepository;
    private final FileStorageService fileStorageService;
    private final RagIntegrationService ragIntegrationService;

    public DocumentServiceImpl(DocumentRepository documentRepository,
                               UserRepository userRepository,
                               FileStorageService fileStorageService,
                               RagIntegrationService ragIntegrationService) {
        this.documentRepository = documentRepository;
        this.userRepository = userRepository;
        this.fileStorageService = fileStorageService;
        this.ragIntegrationService = ragIntegrationService;
    }

    @Override
    @Transactional
    public DocumentResponse uploadDocument(MultipartFile file, UUID userId) {
        User owner = userRepository.findById(userId)
                .orElseThrow(() -> new DocumentNotFoundException("User not found"));

        if (file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Empty file");
        }
        String storedPath = fileStorageService.store(file, userId);

        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status == STATUS_ROLLED_BACK) fileStorageService.delete(storedPath);
            }
        });
        Document document = Document.builder()
                .contentHash(digest(file))
                .owner(owner)
                .filename(file.getOriginalFilename())
                .contentType(file.getContentType())
                .sizeBytes(file.getSize())
                .storagePath(storedPath)
                .build();

        Document saved;
        try {
            saved = documentRepository.saveAndFlush(document);
        } catch (org.springframework.dao.DataIntegrityViolationException ex) {
            if (ex.getMostSpecificCause().getMessage().contains("unique_owner_content")) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Document already uploaded");
            }
            throw ex;
        }
        fileStorageService.attach(saved.getId(), storedPath, file);
        log.info("Document uploaded: id={}", saved.getId());

        // Asynchronously trigger the RAG processing pipeline
        dispatchAfterCommit(saved, userId);

        return toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<DocumentResponse> listDocuments(UUID userId) {
        return documentRepository.findByOwnerIdOrderByCreatedAtDesc(userId)
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public DocumentResponse getDocument(UUID documentId, UUID userId) {
        Document document = documentRepository.findByIdAndOwnerId(documentId, userId)
                .orElseThrow(() -> new DocumentNotFoundException("Document not found"));
        return toResponse(document);
    }

    @Override
    @Transactional
    public void deleteDocument(UUID documentId, UUID userId) {
        Document document = documentRepository.findByIdAndOwnerId(documentId, userId)
                .orElseThrow(() -> new DocumentNotFoundException("Document not found"));

        fileStorageService.delete(document.getStoragePath());
        documentRepository.delete(document);
        log.info("Document deleted: id={}, user={}", documentId, userId);
    }

    private String digest(MultipartFile file) {
        try (var input = file.getInputStream()) {
            var digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[8192];
            for (int n; (n = input.read(buffer)) != -1;) digest.update(buffer, 0, n);
            return HexFormat.of().formatHex(digest.digest());
        } catch (IOException | NoSuchAlgorithmException ex) {
            throw new IllegalStateException("Could not fingerprint upload", ex);
        }
    }

    private void dispatchAfterCommit(Document document, UUID userId) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                ragIntegrationService.triggerProcessing(document.getId(), userId,
                        document.getStoragePath(), document.getAttemptId());
            }
        });
    }

    private boolean canRetry(Document doc) {
        return doc.getUploadStatus() == UploadStatus.FAILED ||
                (doc.getUploadStatus() != UploadStatus.READY &&
                 doc.getUpdatedAt().isBefore(Instant.now().minus(Duration.ofMinutes(15))));
    }

    @Override
    @Transactional
    public DocumentResponse retry(UUID documentId, UUID userId) {
        Document doc = documentRepository.findLockedByIdAndOwnerId(documentId, userId)
                .orElseThrow(() -> new DocumentNotFoundException("Document not found"));
        if (!canRetry(doc)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Document cannot be retried");
        }
        doc.setAttemptId(UUID.randomUUID());
        doc.setFailureReason(null);
        doc.setUploadStatus(UploadStatus.PENDING);
        documentRepository.flush();
        dispatchAfterCommit(doc, userId);
        return toResponse(doc);
    }

    private DocumentResponse toResponse(Document document) {
        return new DocumentResponse(
                document.getId(),
                document.getFilename(),
                document.getUploadStatus(),
                document.getSizeBytes(),
                document.getCreatedAt(),
                document.getPageCount(),
                document.getFailureReason(),
                canRetry(document), document.getCollection(), document.getDeleteAfter()
        );
    }
}
