import { Entity, Index, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH, TenantEntity } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'demo_mt_product' })
export class TenantProductEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  productId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'prd'
  }

  @Property({ type: 'string', length: 128 })
  name!: string

  @Property({ type: 'string', length: 512, nullable: true })
  description?: string

  @Property({ type: 'string', length: 16 })
  @Index()
  status: 'ACTIVE' | 'ARCHIVED' = 'ACTIVE'
}
